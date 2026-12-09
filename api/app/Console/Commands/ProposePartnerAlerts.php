<?php

namespace App\Console\Commands;

use App\Services\PartnerAlerts;
use Illuminate\Console\Command;

/** Checks every area partners watch and records alert proposals; sends nothing. */
class ProposePartnerAlerts extends Command
{
    protected $signature = 'odlar:partner-alerts {--partner= : only this partner}';

    protected $description = 'Propose partner alerts for watched areas (an analyst approves them before anything is sent)';

    public function handle(PartnerAlerts $alerts): int
    {
        $r = $alerts->propose($this->option('partner') ?: null);
        $this->info("Proposed {$r['proposed']} (checked {$r['checked']}, failed {$r['failed']}).");

        return self::SUCCESS;
    }
}
