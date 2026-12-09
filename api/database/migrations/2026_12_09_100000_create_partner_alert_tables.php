<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Alerts for partner dashboards (conaf.odlar.app): areas a partner watches, alerts the
 * system proposes for them, the analyst's decision, and the internal recipients an
 * approved alert goes to. Separate from users/subscriptions/alerts: partners sign in on
 * their own dashboard, and nothing here is ever sent without a person approving it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('partner_watches', function (Blueprint $table) {
            $table->id();
            $table->string('partner', 32);
            $table->foreignId('region_id')->constrained('regions')->cascadeOnDelete();
            // propose an alert when the 7-day risk reaches this level (null: not watched for risk)
            $table->string('risk_threshold', 16)->nullable();
            // … or when a day has at least this many detections (null: not watched for detections)
            $table->unsignedInteger('detections_min')->nullable();
            $table->string('created_by');
            $table->boolean('active')->default(true);
            $table->timestamps();
            $table->unique(['partner', 'region_id']);
            $table->index(['partner', 'active']);
        });

        Schema::create('partner_recipients', function (Blueprint $table) {
            $table->id();
            $table->string('partner', 32)->index();
            $table->string('name');
            $table->string('channel', 16);
            $table->string('email')->nullable();
            $table->bigInteger('telegram_chat_id')->nullable();
            $table->string('telegram_link_token', 64)->nullable()->unique();
            $table->timestamp('telegram_link_expires_at')->nullable();
            $table->string('locale', 8)->default('es');
            $table->boolean('active')->default(true);
            $table->string('created_by');
            $table->timestamps();
        });

        Schema::create('partner_alerts', function (Blueprint $table) {
            $table->id();
            $table->string('partner', 32);
            $table->foreignId('watch_id')->constrained('partner_watches')->cascadeOnDelete();
            $table->foreignId('region_id')->constrained('regions')->cascadeOnDelete();
            $table->string('kind', 16); // risk | detections
            $table->date('as_of');
            $table->string('level', 16)->nullable();
            $table->double('probability')->nullable();
            $table->json('evidence');
            $table->string('status', 16)->default('proposed'); // proposed | approved | dismissed
            $table->string('decided_by')->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->text('note')->nullable();
            $table->timestamps();
            // one proposal per area, kind and day: evaluating again is harmless
            $table->unique(['watch_id', 'kind', 'as_of']);
            $table->index(['partner', 'status']);
        });

        Schema::create('partner_deliveries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('alert_id')->constrained('partner_alerts')->cascadeOnDelete();
            $table->foreignId('recipient_id')->nullable()->constrained('partner_recipients')->nullOnDelete();
            $table->string('channel', 16);
            $table->string('to');
            $table->string('status', 16);
            $table->text('error')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('partner_deliveries');
        Schema::dropIfExists('partner_alerts');
        Schema::dropIfExists('partner_recipients');
        Schema::dropIfExists('partner_watches');
    }
};
