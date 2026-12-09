<?php

namespace App\Http\Controllers\Api;

use App\Enums\RiskLevel;
use App\Http\Controllers\Controller;
use App\Models\PartnerAlert;
use App\Models\PartnerRecipient;
use App\Models\PartnerWatch;
use App\Models\Region;
use App\Services\PartnerAlerts;
use App\Services\TelegramClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Partner alerts, for the partner dashboard's server only (PartnerToken): the watched
 * areas, the proposed and decided alerts, and the internal recipients. "by" is the
 * analyst signed in on the dashboard, recorded with every change.
 */
class PartnerAlertController extends Controller
{
    private const LINK_MINUTES = 30;

    public function __construct(private readonly PartnerAlerts $alerts, private readonly TelegramClient $telegram) {}

    public function watches(string $partner): JsonResponse
    {
        $rows = PartnerWatch::where('partner', $partner)->with('region:id,slug,name_en')->orderBy('id')->get();

        return response()->json(['data' => $rows->map(fn (PartnerWatch $w) => $this->watch($w))]);
    }

    public function addWatch(Request $request, string $partner): JsonResponse
    {
        $data = $request->validate([
            'region' => ['required', 'string', 'max:100'],
            'risk_threshold' => ['nullable', Rule::in(RiskLevel::thresholds())],
            'detections_min' => ['nullable', 'integer', 'min:1', 'max:100000'],
            'by' => ['required', 'email', 'max:255'],
        ]);
        abort_if(empty($data['risk_threshold']) && empty($data['detections_min']), 422, 'Choose a risk level, a number of detections, or both.');
        $region = Region::where('slug', $data['region'])->where('country', config("odlar.partners.{$partner}.country"))->where('level', '!=', 'country')->first();
        abort_unless($region, 422, 'Unknown region for this partner.');

        $watch = PartnerWatch::updateOrCreate(
            ['partner' => $partner, 'region_id' => $region->id],
            ['risk_threshold' => $data['risk_threshold'] ?? null, 'detections_min' => $data['detections_min'] ?? null, 'created_by' => $data['by'], 'active' => true],
        );

        return response()->json(['data' => $this->watch($watch->load('region:id,slug,name_en'))], $watch->wasRecentlyCreated ? 201 : 200);
    }

    public function removeWatch(string $partner, int $id): JsonResponse
    {
        PartnerWatch::where('partner', $partner)->findOrFail($id)->delete();

        return response()->json(['ok' => true]);
    }

    public function index(Request $request, string $partner): JsonResponse
    {
        $status = $request->query('status') === 'proposed' ? [PartnerAlert::PROPOSED] : [PartnerAlert::APPROVED, PartnerAlert::DISMISSED];
        $rows = PartnerAlert::where('partner', $partner)->whereIn('status', $status)
            ->with(['region:id,slug,name_en', 'deliveries'])
            ->orderByDesc($status === [PartnerAlert::PROPOSED] ? 'as_of' : 'decided_at')->orderByDesc('id')
            ->limit(100)->get();

        return response()->json(['data' => $rows->map(fn (PartnerAlert $a) => $this->alert($a))]);
    }

    public function approve(Request $request, string $partner, int $id): JsonResponse
    {
        $data = $request->validate(['by' => ['required', 'email', 'max:255'], 'note' => ['nullable', 'string', 'max:1000']]);
        $row = PartnerAlert::where('partner', $partner)->findOrFail($id);
        $sent = $this->alerts->approve($row, $data['by'], $data['note'] ?? null);
        abort_unless($sent !== null, 409, 'Already decided.');

        return response()->json(['data' => $this->alert($sent)]);
    }

    public function dismiss(Request $request, string $partner, int $id): JsonResponse
    {
        $data = $request->validate(['by' => ['required', 'email', 'max:255'], 'note' => ['nullable', 'string', 'max:1000']]);
        $row = PartnerAlert::where('partner', $partner)->findOrFail($id);
        $claimed = PartnerAlert::whereKey($row->id)->where('status', PartnerAlert::PROPOSED)
            ->update(['status' => PartnerAlert::DISMISSED, 'decided_by' => $data['by'], 'decided_at' => now(), 'note' => $data['note'] ?? null, 'updated_at' => now()]);
        abort_unless($claimed === 1, 409, 'Already decided.');
        $row->refresh();

        return response()->json(['data' => $this->alert($row->load(['region:id,slug,name_en', 'deliveries']))]);
    }

    /** Check every watched area now, instead of waiting for the hourly run. */
    public function evaluate(string $partner): JsonResponse
    {
        return response()->json($this->alerts->propose($partner));
    }

    public function recipients(string $partner): JsonResponse
    {
        $rows = PartnerRecipient::where('partner', $partner)->orderBy('id')->get();

        return response()->json(['data' => $rows->map(fn (PartnerRecipient $r) => $this->recipient($r)), 'telegram' => $this->telegram->enabled()]);
    }

    public function addRecipient(Request $request, string $partner): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'channel' => ['required', Rule::in([PartnerRecipient::EMAIL, PartnerRecipient::TELEGRAM])],
            'email' => ['required_if:channel,email', 'nullable', 'email', 'max:255'],
            'locale' => ['nullable', Rule::in(['es', 'en'])],
            'by' => ['required', 'email', 'max:255'],
        ]);
        if ($data['channel'] === PartnerRecipient::TELEGRAM) {
            abort_unless($this->telegram->enabled(), 503, 'Telegram is not available yet.');
        }
        $r = PartnerRecipient::create([
            'partner' => $partner,
            'name' => $data['name'],
            'channel' => $data['channel'],
            'email' => $data['channel'] === PartnerRecipient::EMAIL ? $data['email'] : null,
            'locale' => $data['locale'] ?? config("odlar.partners.{$partner}.locale", 'es'),
            'created_by' => $data['by'],
        ]);
        $link = null;
        if ($r->channel === PartnerRecipient::TELEGRAM) {
            // the chat is linked when someone sends the bot "/start <code>" from it (a person or a group)
            $code = 'p'.Str::random(31);
            $r->forceFill(['telegram_link_token' => $code, 'telegram_link_expires_at' => now()->addMinutes(self::LINK_MINUTES)])->save();
            $link = $this->telegram->startLink($code);
        }

        return response()->json(['data' => $this->recipient($r), 'telegram_link' => $link], 201);
    }

    public function removeRecipient(string $partner, int $id): JsonResponse
    {
        PartnerRecipient::where('partner', $partner)->findOrFail($id)->delete();

        return response()->json(['ok' => true]);
    }

    private function watch(PartnerWatch $w): array
    {
        return [
            'id' => $w->id,
            'region' => ['slug' => $w->region->slug, 'name' => $w->region->name_en],
            'risk_threshold' => $w->risk_threshold?->value,
            'detections_min' => $w->detections_min,
            'created_by' => $w->created_by,
            'created_at' => $w->created_at?->toIso8601String(),
        ];
    }

    private function alert(PartnerAlert $a): array
    {
        return [
            'id' => $a->id,
            'region' => ['slug' => $a->region->slug, 'name' => $a->region->name_en],
            'kind' => $a->kind,
            'as_of' => $a->as_of->toDateString(),
            'level' => $a->level?->value,
            'probability' => $a->probability,
            'evidence' => $a->evidence,
            'status' => $a->status,
            'decided_by' => $a->decided_by,
            'decided_at' => $a->decided_at?->toIso8601String(),
            'note' => $a->note,
            'created_at' => $a->created_at?->toIso8601String(),
            'deliveries' => $a->deliveries->map(fn ($d) => ['channel' => $d->channel, 'to' => $d->to, 'status' => $d->status])->values(),
        ];
    }

    private function recipient(PartnerRecipient $r): array
    {
        return [
            'id' => $r->id,
            'name' => $r->name,
            'channel' => $r->channel,
            'email' => $r->email,
            'locale' => $r->locale,
            'linked' => $r->channel === PartnerRecipient::EMAIL || $r->telegram_chat_id !== null,
            'created_by' => $r->created_by,
        ];
    }
}
