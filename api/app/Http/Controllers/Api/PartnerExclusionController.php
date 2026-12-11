<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PartnerExclusion;
use App\Services\MlClient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;

/**
 * False-positive reports and the partner's own model data, for the partner dashboard's
 * server only (PartnerToken). A report takes effect only once a second person confirms
 * it ("four eyes"): the record and the model of every partner rest on these.
 */
class PartnerExclusionController extends Controller
{
    public function __construct(private readonly MlClient $ml) {}

    public function index(Request $request, string $partner): JsonResponse
    {
        $status = $request->query('status');
        $rows = PartnerExclusion::where('partner', $partner)
            ->when(in_array($status, [PartnerExclusion::PENDING, PartnerExclusion::APPROVED, PartnerExclusion::REJECTED], true),
                fn ($q) => $q->where('status', $status))
            ->orderByRaw("case status when 'pending' then 0 when 'approved' then 1 else 2 end")
            ->orderByDesc('id')->limit(500)->get();

        return response()->json(['data' => $rows->map(fn (PartnerExclusion $e) => $this->row($e))->values()]);
    }

    public function store(Request $request, string $partner): JsonResponse
    {
        $data = $request->validate([
            'lat' => ['required', 'numeric', 'between:-90,90'],
            'lon' => ['required', 'numeric', 'between:-180,180'],
            'radius_km' => ['required', 'numeric', 'min:0.2', 'max:5'],
            'scope' => ['required', Rule::in(PartnerExclusion::SCOPES)],
            'date' => ['required_if:scope,day', 'nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            'reason' => ['required', Rule::in(PartnerExclusion::REASONS)],
            'label' => ['nullable', 'string', 'max:160'],
            'comment' => ['nullable', 'string', 'max:2000'],
            'unit' => ['nullable', 'string', 'max:100'],
            'detection' => ['nullable', 'array'],
            'detection.date' => ['nullable', 'date_format:Y-m-d'],
            'detection.sensor' => ['nullable', Rule::in(['M', 'V'])],
            'detection.frp' => ['nullable', 'numeric'],
            'by' => ['required', 'email', 'max:255'],
        ]);

        $row = PartnerExclusion::create([
            ...collect($data)->except(['by', 'date', 'detection'])->all(),
            'partner' => $partner,
            'date' => $data['scope'] === 'day' ? $data['date'] : null,
            'detection' => isset($data['detection']) ? collect($data['detection'])->only(['date', 'sensor', 'frp'])->all() : null,
            'source' => 'partner',
            'reported_by' => strtolower($data['by']),
        ]);

        return response()->json(['data' => $this->row($row)], 201);
    }

    public function approve(Request $request, string $partner, int $id): JsonResponse
    {
        return $this->decide($request, $partner, $id, PartnerExclusion::APPROVED);
    }

    public function reject(Request $request, string $partner, int $id): JsonResponse
    {
        return $this->decide($request, $partner, $id, PartnerExclusion::REJECTED);
    }

    /** The reporter withdraws a report nobody has decided on yet. */
    public function destroy(Request $request, string $partner, int $id): JsonResponse
    {
        $data = $request->validate(['by' => ['required', 'email', 'max:255']]);
        $row = PartnerExclusion::where('partner', $partner)->findOrFail($id);
        abort_unless($row->status === PartnerExclusion::PENDING, 409, 'Already decided.');
        abort_unless(strtolower($data['by']) === $row->reported_by, 403, 'Only the person who reported it can withdraw it.');
        $row->delete();

        return response()->json(['ok' => true]);
    }

    /** The partner's own 7-day risk (busy-week and extreme-week probability) per unit. */
    public function risk(string $partner): Response
    {
        return $this->proxy("/partners/{$partner}/risk");
    }

    /** Exclusions applied to the partner's record, with the detections each removed. */
    public function applied(string $partner): Response
    {
        return $this->proxy("/partners/{$partner}/exclusions");
    }

    /** A unit's weekly record with the partner's exclusions taken out. */
    public function weekly(string $partner, string $slug): Response
    {
        return $this->proxy("/partners/{$partner}/series/{$slug}/weekly");
    }

    /** A unit's scores as issued each day. */
    public function history(string $partner, string $slug): Response
    {
        return $this->proxy("/partners/{$partner}/history/{$slug}");
    }

    private function proxy(string $path): Response
    {
        $r = $this->ml->cachedGet($path);

        return response($r['body'], 200, ['Content-Type' => $r['type'], 'X-Cache' => $r['hit'] ? 'HIT' : 'MISS']);
    }

    private function decide(Request $request, string $partner, int $id, string $status): JsonResponse
    {
        $data = $request->validate(['by' => ['required', 'email', 'max:255'], 'note' => ['nullable', 'string', 'max:1000']]);
        $by = strtolower($data['by']);
        $row = PartnerExclusion::where('partner', $partner)->findOrFail($id);
        abort_if($by === $row->reported_by, 403, 'A report is confirmed by someone other than the person who made it.');
        $claimed = PartnerExclusion::whereKey($row->id)->where('status', PartnerExclusion::PENDING)
            ->update(['status' => $status, 'decided_by' => $by, 'decided_at' => now(), 'note' => $data['note'] ?? null, 'updated_at' => now()]);
        abort_unless($claimed === 1, 409, 'Already decided.');

        return response()->json(['data' => $this->row($row->refresh())]);
    }

    /** @return array<string, mixed> */
    private function row(PartnerExclusion $e): array
    {
        return [
            'id' => $e->id,
            'lat' => $e->lat,
            'lon' => $e->lon,
            'radius_km' => $e->radius_km,
            'scope' => $e->scope,
            'date' => $e->date?->toDateString(),
            'reason' => $e->reason,
            'label' => $e->label,
            'comment' => $e->comment,
            'unit' => $e->unit,
            'detection' => $e->detection,
            'evidence' => $e->evidence,
            'source' => $e->source,
            'status' => $e->status,
            'reported_by' => $e->reported_by,
            'decided_by' => $e->decided_by,
            'decided_at' => $e->decided_at?->toIso8601String(),
            'note' => $e->note,
            'created_at' => $e->created_at?->toIso8601String(),
        ];
    }
}
