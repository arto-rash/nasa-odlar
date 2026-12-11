<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Detections a partner says are not vegetation fires (a smelter, a mine, a false
 * detection on one day). Reported from the partner's map or proposed by ODLAR's own
 * check, then confirmed by a second person. Approved ones are exported daily to the ML
 * service (odlar:partner-exclusions), which takes them out of that partner's record and
 * trains its model without them. odlar.app's record is not affected.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('partner_exclusions', function (Blueprint $table) {
            $table->id();
            $table->string('partner', 32);
            $table->double('lat');
            $table->double('lon');
            $table->double('radius_km');
            $table->string('scope', 8); // all | day
            $table->date('date')->nullable(); // the day, for scope = day
            $table->string('reason', 24); // industry | mine | flare | volcano | burn | persistent | other
            $table->string('label', 160)->nullable();
            $table->text('comment')->nullable();
            $table->string('unit', 100)->nullable(); // the province's slug, for lists
            $table->json('detection')->nullable(); // the clicked detection (date, sensor, frp)
            $table->json('evidence')->nullable(); // ODLAR's check, for proposals
            $table->string('source', 16)->default('partner'); // partner | odlar
            $table->string('status', 16)->default('pending'); // pending | approved | rejected
            $table->string('reported_by');
            $table->string('decided_by')->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->text('note')->nullable();
            $table->timestamps();
            $table->index(['partner', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('partner_exclusions');
    }
};
