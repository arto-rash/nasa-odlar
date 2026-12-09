<?php

use App\Mail\PartnerAlertMail;
use App\Models\PartnerAlert;
use App\Models\PartnerRecipient;
use App\Models\PartnerWatch;
use App\Models\Region;
use App\Services\PartnerAlerts;
use Carbon\CarbonImmutable;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;

beforeEach(function () {
    Mail::fake();
    config(['odlar.partner_token' => 'partner-secret']);
    $this->region = Region::factory()->create(['slug' => 'cl-provincia-de-concepcion', 'name_en' => 'Provincia de Concepción', 'country' => 'cl', 'level' => 'province']);
    $this->by = 'analyst@conaf.test';
});

function partner(string $method, string $uri, array $body = [], ?string $token = 'partner-secret')
{
    return test()->json($method, "/api/v1/partners/conaf/{$uri}", $body, $token ? ['X-Partner-Token' => $token] : []);
}

function hotspotsPayload(array $points): array
{
    return ['columns' => ['date', 'lat', 'lon', 'sensor', 'satellite', 'frp'], 'points' => $points, 'truncated' => false];
}

function watchFor(Region $region, array $attrs = []): PartnerWatch
{
    return PartnerWatch::create(['partner' => 'conaf', 'region_id' => $region->id, 'created_by' => 'a@conaf.test', ...$attrs]);
}

it('only answers the partner server with the shared token', function () {
    partner('GET', 'watches', token: null)->assertUnauthorized();
    partner('GET', 'watches', token: 'wrong')->assertUnauthorized();
    partner('GET', 'watches')->assertOk();
    test()->getJson('/api/v1/partners/nobody/watches', ['X-Partner-Token' => 'partner-secret'])->assertNotFound();
});

it('does not exist without a configured token', function () {
    config(['odlar.partner_token' => null, 'odlar.frontend_token' => null]);
    partner('GET', 'watches')->assertNotFound();
});

it('falls back to the frontend token', function () {
    config(['odlar.partner_token' => null, 'odlar.frontend_token' => 'front']);
    partner('GET', 'watches', token: 'front')->assertOk();
});

it('adds, updates and removes a watched area of the partner country only', function () {
    $other = Region::factory()->create(['slug' => 'az-sabirabad', 'country' => 'az', 'level' => 'district']);

    partner('POST', 'watches', ['region' => 'az-sabirabad', 'risk_threshold' => 'high', 'by' => $this->by])->assertStatus(422);
    partner('POST', 'watches', ['region' => $this->region->slug, 'by' => $this->by])->assertStatus(422);
    $id = partner('POST', 'watches', ['region' => $this->region->slug, 'risk_threshold' => 'high', 'by' => $this->by])
        ->assertCreated()->assertJsonPath('data.risk_threshold', 'high')->json('data.id');
    partner('POST', 'watches', ['region' => $this->region->slug, 'detections_min' => 5, 'by' => $this->by])
        ->assertOk()->assertJsonPath('data.id', $id)->assertJsonPath('data.detections_min', 5)->assertJsonPath('data.risk_threshold', null);
    partner('DELETE', "watches/{$id}")->assertOk();

    expect(PartnerWatch::count())->toBe(0)->and($other->exists)->toBeTrue();
});

it('proposes a risk alert once per day and never sends it by itself', function () {
    Http::fake([ml('/risk/*') => Http::response(riskPayload($this->region->slug, 'very_high', '2026-12-08', 0.71))]);
    watchFor($this->region, ['risk_threshold' => 'high']);
    PartnerRecipient::create(['partner' => 'conaf', 'name' => 'Central', 'channel' => 'email', 'email' => 'central@conaf.test', 'created_by' => $this->by]);

    expect(app(PartnerAlerts::class)->propose())->toMatchArray(['proposed' => 1, 'checked' => 1, 'failed' => 0]);
    expect(app(PartnerAlerts::class)->propose()['proposed'])->toBe(0);

    $alert = PartnerAlert::sole();
    expect($alert)->status->toBe('proposed')->kind->toBe('risk')->probability->toBe(0.71)
        ->and($alert->as_of->toDateString())->toBe('2026-12-08')
        ->and($alert->evidence['threshold'])->toBe('high');
    Mail::assertNothingSent();
});

it('does not propose below the threshold', function () {
    Http::fake([ml('/risk/*') => Http::response(riskPayload($this->region->slug, 'moderate'))]);
    watchFor($this->region, ['risk_threshold' => 'high']);

    expect(app(PartnerAlerts::class)->propose()['proposed'])->toBe(0);
});

it('proposes a detections alert for the latest day that reaches the minimum', function () {
    Http::fake([ml('/hotspots*') => Http::response(hotspotsPayload([
        ['2026-12-07', -36.8, -73.0, 'V', 'N20', 3.1],
        ['2026-12-08', -36.8, -73.0, 'V', 'N20', 9.5],
        ['2026-12-08', -36.9, -73.1, 'M', 'Terra', 20.0],
        ['2026-12-08', -36.7, -72.9, 'V', 'N20', 4.0],
    ]))]);
    watchFor($this->region, ['detections_min' => 3]);

    expect(app(PartnerAlerts::class)->propose(today: CarbonImmutable::parse('2026-12-09'))['proposed'])->toBe(1);
    $alert = PartnerAlert::sole();
    expect($alert->kind)->toBe('detections')
        ->and($alert->as_of->toDateString())->toBe('2026-12-08')
        ->and($alert->evidence)->toMatchArray(['count' => 3, 'viirs' => 2, 'modis' => 1, 'frp_max' => 20.0, 'minimum' => 3])
        ->and($alert->evidence['points'])->toHaveCount(3);
    Http::assertSent(fn ($r) => str_contains($r->url(), 'start=2026-12-07') && str_contains($r->url(), 'end=2026-12-08') && str_contains($r->url(), 'region=cl-provincia-de-concepcion'));

    watchFor(Region::factory()->create(['country' => 'cl', 'level' => 'province']), ['detections_min' => 4]);
    expect(app(PartnerAlerts::class)->propose(today: CarbonImmutable::parse('2026-12-09'))['proposed'])->toBe(0);
});

it('sends an approved alert to every reachable recipient, once', function () {
    Http::fake(['api.telegram.org/*' => Http::response(['ok' => true, 'result' => []])]);
    config(['services.telegram' => ['token' => 'T:T', 'username' => 'odlar_test_bot', 'webhook_secret' => 's']]);
    $alert = PartnerAlert::create(['partner' => 'conaf', 'watch_id' => watchFor($this->region, ['risk_threshold' => 'high'])->id, 'region_id' => $this->region->id,
        'kind' => 'risk', 'as_of' => '2026-12-08', 'level' => 'high', 'probability' => 0.5, 'evidence' => ['expected7' => 4, 'normal7' => 2]]);
    PartnerRecipient::create(['partner' => 'conaf', 'name' => 'Central', 'channel' => 'email', 'email' => 'central@conaf.test', 'created_by' => $this->by]);
    $chat = PartnerRecipient::create(['partner' => 'conaf', 'name' => 'Brigadas', 'channel' => 'telegram', 'created_by' => $this->by]);
    $chat->forceFill(['telegram_chat_id' => -100123])->save();
    PartnerRecipient::create(['partner' => 'conaf', 'name' => 'Unlinked', 'channel' => 'telegram', 'created_by' => $this->by]);
    PartnerRecipient::create(['partner' => 'other', 'name' => 'Not ours', 'channel' => 'email', 'email' => 'x@other.test', 'created_by' => $this->by]);

    partner('POST', "alerts/{$alert->id}/approve", ['by' => $this->by, 'note' => 'Reforzar brigadas'])
        ->assertOk()->assertJsonPath('data.status', 'approved')->assertJsonPath('data.decided_by', $this->by)
        ->assertJsonCount(2, 'data.deliveries');
    partner('POST', "alerts/{$alert->id}/approve", ['by' => 'other@conaf.test'])->assertStatus(409);
    partner('POST', "alerts/{$alert->id}/dismiss", ['by' => 'other@conaf.test'])->assertStatus(409);

    Mail::assertSent(PartnerAlertMail::class, 1);
    Mail::assertSent(PartnerAlertMail::class, fn ($m) => $m->hasTo('central@conaf.test') && $m->locale === 'es');
    Http::assertSentCount(1);
    Http::assertSent(fn ($r) => $r['chat_id'] === -100123 && str_contains($r['text'], 'Reforzar brigadas') && str_contains($r['text'], 'SENAPRED'));
});

it('dismisses a proposal without sending anything', function () {
    $alert = PartnerAlert::create(['partner' => 'conaf', 'watch_id' => watchFor($this->region, ['risk_threshold' => 'high'])->id, 'region_id' => $this->region->id,
        'kind' => 'risk', 'as_of' => '2026-12-08', 'level' => 'high', 'evidence' => []]);
    PartnerRecipient::create(['partner' => 'conaf', 'name' => 'Central', 'channel' => 'email', 'email' => 'central@conaf.test', 'created_by' => $this->by]);

    partner('GET', 'alerts?status=proposed')->assertJsonCount(1, 'data');
    partner('POST', "alerts/{$alert->id}/dismiss", ['by' => $this->by, 'note' => 'Quema autorizada'])->assertOk()->assertJsonPath('data.status', 'dismissed');
    partner('GET', 'alerts?status=proposed')->assertJsonCount(0, 'data');
    partner('GET', 'alerts')->assertJsonCount(1, 'data')->assertJsonPath('data.0.note', 'Quema autorizada');
    Mail::assertNothingSent();
});

it('keeps partners apart', function () {
    $alert = PartnerAlert::create(['partner' => 'conaf', 'watch_id' => watchFor($this->region, ['risk_threshold' => 'high'])->id, 'region_id' => $this->region->id,
        'kind' => 'risk', 'as_of' => '2026-12-08', 'evidence' => []]);
    config(['odlar.partners.other' => ['name' => 'Other', 'country' => 'cl', 'url' => 'https://other.test', 'locale' => 'en']]);

    test()->postJson("/api/v1/partners/other/alerts/{$alert->id}/approve", ['by' => $this->by], ['X-Partner-Token' => 'partner-secret'])->assertNotFound();
    test()->getJson('/api/v1/partners/other/alerts?status=proposed', ['X-Partner-Token' => 'partner-secret'])->assertJsonCount(0, 'data');
});

it('links a Telegram chat to a recipient with a one-time code', function () {
    Http::fake(['api.telegram.org/*' => Http::response(['ok' => true, 'result' => []])]);
    config(['services.telegram' => ['token' => 'T:T', 'username' => 'odlar_test_bot', 'webhook_secret' => 'hook-secret']]);

    $res = partner('POST', 'recipients', ['name' => 'Brigadas Biobío', 'channel' => 'telegram', 'by' => $this->by])->assertCreated()->assertJsonPath('data.linked', false);
    $code = substr($res->json('telegram_link'), strlen('https://t.me/odlar_test_bot?start='));
    expect($code)->toStartWith('p');

    test()->postJson('/api/v1/telegram/webhook/hook-secret', ['message' => ['chat' => ['id' => -100777], 'text' => "/start {$code}", 'from' => ['language_code' => 'es']]], ['X-Telegram-Bot-Api-Secret-Token' => 'hook-secret'])->assertOk();

    expect(PartnerRecipient::sole())->telegram_chat_id->toBe(-100777)->telegram_link_token->toBeNull();
    partner('GET', 'recipients')->assertJsonPath('data.0.linked', true);
    Http::assertSent(fn ($r) => $r['chat_id'] === -100777 && str_contains($r['text'], 'Brigadas Biobío'));
});

it('requires an e-mail address for e-mail recipients', function () {
    partner('POST', 'recipients', ['name' => 'Central', 'channel' => 'email', 'by' => $this->by])->assertStatus(422);
    partner('POST', 'recipients', ['name' => 'Central', 'channel' => 'email', 'email' => 'central@conaf.test', 'by' => $this->by])->assertCreated();
});

it('is scheduled hourly', function () {
    $events = collect(app(Schedule::class)->events())->filter(fn ($e) => str_contains($e->command, 'odlar:partner-alerts'));
    expect($events)->toHaveCount(1)->and($events->first()->expression)->toBe('20 * * * *');
});
