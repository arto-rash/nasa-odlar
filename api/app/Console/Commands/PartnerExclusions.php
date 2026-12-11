<?php

namespace App\Console\Commands;

use App\Models\PartnerExclusion;
use Illuminate\Console\Command;

/**
 * Prints a partner's approved exclusions as the ML service reads them
 * (artifacts/partners/<id>/exclusions.json). deploy/refresh.sh writes it there daily,
 * before the partner's record is rebuilt and scored.
 */
class PartnerExclusions extends Command
{
    protected $signature = 'odlar:partner-exclusions {partner}';

    protected $description = "Print a partner's approved exclusions as JSON for the ML service";

    public function handle(): int
    {
        $partner = (string) $this->argument('partner');
        if (config("odlar.partners.{$partner}") === null) {
            $this->error("Unknown partner {$partner}.");

            return self::FAILURE;
        }
        $rows = PartnerExclusion::where('partner', $partner)->where('status', PartnerExclusion::APPROVED)->orderBy('id')->get();
        $this->line(json_encode([
            'partner' => $partner,
            'exported_at' => now()->toIso8601String(),
            'exclusions' => $rows->map(fn (PartnerExclusion $e) => $e->forModel())->values(),
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

        return self::SUCCESS;
    }
}
