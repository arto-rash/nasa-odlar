<?php

namespace App\Console\Commands;

use App\Models\PartnerExclusion;
use Illuminate\Console\Command;

/**
 * Adds places to a partner's review list from a JSON file: ODLAR's own check for steady
 * heat sources (python -m odlar.partners.propose) and exclusions agreed outside the
 * dashboard (e.g. in a meeting, with "status": "approved"). A site within 1 km of one
 * already listed is skipped, so running it again adds nothing twice.
 *
 *   {"sites": [{"lat": .., "lon": .., "radius_km": .., "unit": "..", "evidence": {..},
 *               "reason": "industry", "label": "..", "status": "approved", "reported_by": "..", "decided_by": ".."}]}
 */
class ImportPartnerProposals extends Command
{
    protected $signature = 'odlar:partner-proposals {partner} {file}';

    protected $description = "Add proposed (or agreed) exclusions to a partner's review list";

    public function handle(): int
    {
        $partner = (string) $this->argument('partner');
        if (config("odlar.partners.{$partner}") === null) {
            $this->error("Unknown partner {$partner}.");

            return self::FAILURE;
        }
        $sites = json_decode((string) file_get_contents((string) $this->argument('file')), true)['sites'] ?? [];
        $existing = PartnerExclusion::where('partner', $partner)->where('scope', 'all')->get(['lat', 'lon']);
        $added = 0;
        foreach ($sites as $s) {
            $near = $existing->contains(fn ($e) => $this->km($e->lat, $e->lon, (float) $s['lat'], (float) $s['lon']) < 1.0);
            if ($near) {
                continue;
            }
            $status = ($s['status'] ?? null) === PartnerExclusion::APPROVED ? PartnerExclusion::APPROVED : PartnerExclusion::PENDING;
            $row = PartnerExclusion::create([
                'partner' => $partner,
                'lat' => (float) $s['lat'],
                'lon' => (float) $s['lon'],
                'radius_km' => (float) $s['radius_km'],
                'scope' => 'all',
                'reason' => $s['reason'] ?? 'persistent',
                'label' => $s['label'] ?? null,
                'comment' => $s['comment'] ?? null,
                'unit' => $s['unit'] ?? null,
                'evidence' => $s['evidence'] ?? null,
                'source' => $s['source'] ?? 'odlar',
                'status' => $status,
                'reported_by' => $s['reported_by'] ?? 'ODLAR',
                'decided_by' => $status === PartnerExclusion::APPROVED ? ($s['decided_by'] ?? 'ODLAR') : null,
                'decided_at' => $status === PartnerExclusion::APPROVED ? now() : null,
            ]);
            $existing->push($row);
            $added++;
        }
        $this->info("Added {$added} of ".count($sites).' sites.');

        return self::SUCCESS;
    }

    private function km(float $la1, float $lo1, float $la2, float $lo2): float
    {
        return hypot(($la1 - $la2) * 111.0, ($lo1 - $lo2) * 111.0 * cos(deg2rad($la1)));
    }
}
