<?php

namespace App\Services;

use App\Enums\RiskLevel;
use App\Exceptions\MlRequestException;
use App\Exceptions\MlUnavailableException;
use App\Mail\PartnerAlertMail;
use App\Models\PartnerAlert;
use App\Models\PartnerRecipient;
use App\Models\PartnerWatch;
use Carbon\CarbonImmutable;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Throwable;

/**
 * Partner alerts in two steps. propose(): for every watched area, compare the 7-day risk
 * and the latest day's detections with the area's triggers and record a proposal (at most
 * one per area, kind and day). approve(): only when an analyst approves one is it sent to
 * the partner's internal recipients. Nothing here reaches the public.
 */
class PartnerAlerts
{
    /** Most detection points kept as evidence (the count is always complete). */
    private const EVIDENCE_POINTS = 300;

    /** @var array<string, array|null> per-run memo of ML answers */
    private array $memo = [];

    public function __construct(private readonly MlClient $ml, private readonly TelegramClient $telegram) {}

    /** @return array{proposed: int, checked: int, failed: int} */
    public function propose(?string $partner = null, ?CarbonImmutable $today = null): array
    {
        $this->memo = [];
        $today ??= CarbonImmutable::now('UTC')->startOfDay();
        $proposed = $checked = $failed = 0;

        PartnerWatch::query()->where('active', true)
            ->when($partner, fn ($q) => $q->where('partner', $partner))
            ->with('region')->orderBy('id')
            ->each(function (PartnerWatch $watch) use ($today, &$proposed, &$checked, &$failed) {
                $ok = true;
                if ($watch->risk_threshold) {
                    $risk = $this->fetch("/risk/{$watch->region->slug}");
                    $ok = $risk !== null;
                    if ($risk && $this->proposeRisk($watch, $risk)) {
                        $proposed++;
                    }
                }
                if ($watch->detections_min) {
                    $days = $this->fetch('/hotspots', [
                        'start' => $today->subDays(2)->toDateString(),
                        'end' => $today->subDay()->toDateString(),
                        'region' => $watch->region->slug,
                        'limit' => 50000,
                    ]);
                    $ok = $ok && $days !== null;
                    if ($days && $this->proposeDetections($watch, $days)) {
                        $proposed++;
                    }
                }
                $ok ? $checked++ : $failed++;
            });

        return ['proposed' => $proposed, 'checked' => $checked, 'failed' => $failed];
    }

    private function proposeRisk(PartnerWatch $watch, array $risk): bool
    {
        $level = RiskLevel::tryFrom((string) data_get($risk, 'short.level'));
        $asOf = data_get($risk, 'as_of');
        if (! $level || ! $asOf || ! $level->atLeast($watch->risk_threshold)) {
            return false;
        }

        return $this->record($watch, PartnerAlert::RISK, $asOf, $level, data_get($risk, 'short.probability'), [
            'threshold' => $watch->risk_threshold->value,
            'expected7' => data_get($risk, 'short.expected7'),
            'normal7' => data_get($risk, 'short.normal7'),
            'recent7' => data_get($risk, 'short.recent7'),
            'drivers' => array_values((array) data_get($risk, 'short.drivers', [])),
            'days' => array_map(
                fn ($d) => ['date' => $d['date'] ?? null, 'danger' => $d['danger'] ?? null, 'tmax' => $d['tmax'] ?? null, 'rh' => $d['rh'] ?? null, 'wind' => $d['wind'] ?? null],
                array_slice((array) data_get($risk, 'daily', []), 0, 7),
            ),
        ]);
    }

    /** The latest day with detections in the area, if it reaches the area's minimum. */
    private function proposeDetections(PartnerWatch $watch, array $hotspots): bool
    {
        $cols = array_flip((array) ($hotspots['columns'] ?? []));
        if (! isset($cols['date'], $cols['lat'], $cols['lon'])) {
            return false;
        }
        $byDay = [];
        foreach ((array) ($hotspots['points'] ?? []) as $p) {
            $byDay[substr((string) $p[$cols['date']], 0, 10)][] = $p;
        }
        if (! $byDay) {
            return false;
        }
        krsort($byDay);
        $day = array_key_first($byDay);
        $points = $byDay[$day];
        if (count($points) < $watch->detections_min) {
            return false;
        }
        $sensor = $cols['sensor'] ?? null;
        $frp = $cols['frp'] ?? null;
        $viirs = $sensor === null ? 0 : count(array_filter($points, fn ($p) => $p[$sensor] === 'V'));
        $lons = array_map(fn ($p) => (float) $p[$cols['lon']], $points);
        $lats = array_map(fn ($p) => (float) $p[$cols['lat']], $points);
        $step = max(1, (int) ceil(count($points) / self::EVIDENCE_POINTS));

        return $this->record($watch, PartnerAlert::DETECTIONS, $day, null, null, [
            'minimum' => $watch->detections_min,
            'count' => count($points),
            'viirs' => $viirs,
            'modis' => count($points) - $viirs,
            'frp_max' => $frp === null ? null : max(array_map(fn ($p) => (float) $p[$frp], $points)),
            'bbox' => [min($lons), min($lats), max($lons), max($lats)],
            'points' => array_values(array_map(
                fn ($p) => [round((float) $p[$cols['lon']], 4), round((float) $p[$cols['lat']], 4), $sensor !== null && $p[$sensor] === 'V' ? 1 : 0],
                array_filter($points, fn ($p, $i) => $i % $step === 0, ARRAY_FILTER_USE_BOTH),
            )),
        ]);
    }

    private function record(PartnerWatch $watch, string $kind, string $asOf, ?RiskLevel $level, mixed $probability, array $evidence): bool
    {
        if ($watch->alerts()->where('kind', $kind)->whereDate('as_of', $asOf)->exists()) {
            return false;
        }
        try {
            DB::transaction(fn () => PartnerAlert::create([
                'partner' => $watch->partner,
                'watch_id' => $watch->id,
                'region_id' => $watch->region_id,
                'kind' => $kind,
                'as_of' => $asOf,
                'level' => $level,
                'probability' => is_numeric($probability) ? (float) $probability : null,
                'evidence' => $evidence,
            ]));
        } catch (UniqueConstraintViolationException) {
            return false;
        }

        return true;
    }

    /**
     * An analyst's yes: claim the proposal (one atomic update, so two people pressing at
     * once send it once) and send it to every reachable recipient. Null if already decided.
     */
    public function approve(PartnerAlert $alert, string $by, ?string $note): ?PartnerAlert
    {
        $claimed = PartnerAlert::whereKey($alert->id)->where('status', PartnerAlert::PROPOSED)
            ->update(['status' => PartnerAlert::APPROVED, 'decided_by' => $by, 'decided_at' => now(), 'note' => $note, 'updated_at' => now()]);
        if ($claimed !== 1) {
            return null;
        }
        $alert->refresh()->load('region');

        PartnerRecipient::query()->where('partner', $alert->partner)->where('active', true)->orderBy('id')
            ->each(function (PartnerRecipient $r) use ($alert) {
                if (! $r->reachable()) {
                    return;
                }
                [$status, $error] = $r->channel === PartnerRecipient::EMAIL ? $this->email($alert, $r) : $this->telegramTo($alert, $r);
                $alert->deliveries()->create([
                    'recipient_id' => $r->id,
                    'channel' => $r->channel,
                    'to' => $r->channel === PartnerRecipient::EMAIL ? $r->email : $r->name,
                    'status' => $status,
                    'error' => $error,
                ]);
            });

        return $alert->load('deliveries');
    }

    /** @return array{0: string, 1: ?string} */
    private function email(PartnerAlert $alert, PartnerRecipient $r): array
    {
        try {
            Mail::to($r->email)->send(new PartnerAlertMail($alert, $r->locale));

            return ['sent', null];
        } catch (Throwable $e) {
            Log::warning('Partner alert e-mail failed', ['alert_id' => $alert->id, 'error' => $e->getMessage()]);

            return ['failed', mb_substr($e->getMessage(), 0, 500)];
        }
    }

    /** @return array{0: string, 1: ?string} */
    private function telegramTo(PartnerAlert $alert, PartnerRecipient $r): array
    {
        if (! $this->telegram->enabled()) {
            return ['not_available', null];
        }
        try {
            $this->telegram->send($r->telegram_chat_id, self::text($alert, $r->locale), ['text' => __('partner.open', [], $r->locale), 'url' => $alert->url()]);

            return ['sent', null];
        } catch (Throwable $e) {
            Log::warning('Partner alert Telegram message failed', ['alert_id' => $alert->id, 'error' => $e->getMessage()]);

            return ['failed', mb_substr($e->getMessage(), 0, 500)];
        }
    }

    /** The alert as plain text (Telegram, and the e-mail's text part). */
    public static function text(PartnerAlert $alert, string $locale): string
    {
        $region = $alert->region->name_en;
        $e = $alert->evidence;
        $what = $alert->kind === PartnerAlert::RISK
            ? __('partner.risk', [
                'level' => __('partner.levels.'.$alert->level?->value, [], $locale),
                'probability' => $alert->probability !== null ? round($alert->probability * 100) : '–',
                'expected' => isset($e['expected7']) ? round((float) $e['expected7'], 1) : '–',
                'normal' => isset($e['normal7']) ? round((float) $e['normal7'], 1) : '–',
            ], $locale)
            : __('partner.detections', ['count' => $e['count'] ?? 0, 'date' => $alert->as_of->toDateString()], $locale);
        $lines = [
            __('partner.title', ['region' => $region], $locale),
            $what,
            __('partner.approved', ['by' => $alert->decided_by, 'at' => $alert->decided_at?->setTimezone('America/Santiago')->format('Y-m-d H:i')], $locale),
        ];
        if (filled($alert->note)) {
            $lines[] = __('partner.note', ['note' => $alert->note], $locale);
        }
        $lines[] = __('partner.disclaimer', [], $locale);

        return implode("\n\n", $lines);
    }

    private function fetch(string $path, array $query = []): ?array
    {
        $key = $path.'?'.http_build_query($query);
        if (! array_key_exists($key, $this->memo)) {
            try {
                $this->memo[$key] = (array) $this->ml->json($path, $query);
            } catch (MlRequestException|MlUnavailableException $e) {
                Log::warning('Partner alert lookup failed', ['path' => $path, 'error' => $e->getMessage()]);
                $this->memo[$key] = null;
            }
        }

        return $this->memo[$key];
    }
}
