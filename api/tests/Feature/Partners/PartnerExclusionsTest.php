<?php

use App\Models\PartnerExclusion;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    config(['odlar.partner_token' => 'partner-secret']);
});

function exclusions(string $method, string $uri = '', array $body = [], ?string $token = 'partner-secret')
{
    return test()->json($method, '/api/v1/partners/conaf/exclusions'.$uri, $body, $token ? ['X-Partner-Token' => $token] : []);
}

function exclusionReport(array $attrs = []): array
{
    return [
        'lat' => -34.105, 'lon' => -70.455, 'radius_km' => 1.5, 'scope' => 'all', 'reason' => 'industry',
        'comment' => 'Fundición', 'unit' => 'cl-provincia-de-cachapoal', 'detection' => ['date' => '2026-12-01', 'sensor' => 'V', 'frp' => 4.2],
        'by' => 'Analyst@conaf.test', ...$attrs,
    ];
}

it('only answers the partner server with the shared token', function () {
    exclusions('GET', token: null)->assertUnauthorized();
    exclusions('GET', token: 'wrong')->assertUnauthorized();
    test()->getJson('/api/v1/partners/nobody/exclusions', ['X-Partner-Token' => 'partner-secret'])->assertNotFound();
});

it('records a report as pending, with the reporter lower-cased', function () {
    exclusions('POST', '', exclusionReport())->assertCreated()
        ->assertJsonPath('data.status', 'pending')
        ->assertJsonPath('data.reported_by', 'analyst@conaf.test')
        ->assertJsonPath('data.date', null)
        ->assertJsonPath('data.detection.sensor', 'V');
    exclusions('GET')->assertOk()->assertJsonCount(1, 'data');
});

it('needs the day for a one-day report and refuses odd input', function () {
    exclusions('POST', '', exclusionReport(['scope' => 'day']))->assertStatus(422);
    exclusions('POST', '', exclusionReport(['scope' => 'day', 'date' => now()->addDay()->toDateString()]))->assertStatus(422);
    exclusions('POST', '', exclusionReport(['radius_km' => 40]))->assertStatus(422);
    exclusions('POST', '', exclusionReport(['reason' => 'because']))->assertStatus(422);
    exclusions('POST', '', exclusionReport(['scope' => 'day', 'date' => '2026-02-02']))->assertCreated()->assertJsonPath('data.date', '2026-02-02');
});

it('is confirmed by a second person only, and only once', function () {
    $id = exclusions('POST', '', exclusionReport())->json('data.id');

    exclusions('POST', "/{$id}/approve", ['by' => 'analyst@conaf.test'])->assertForbidden();
    exclusions('POST', "/{$id}/approve", ['by' => 'chief@conaf.test', 'note' => 'Visto en imagen'])->assertOk()
        ->assertJsonPath('data.status', 'approved')->assertJsonPath('data.decided_by', 'chief@conaf.test');
    exclusions('POST', "/{$id}/reject", ['by' => 'other@conaf.test'])->assertStatus(409);
});

it('lets only the reporter withdraw an undecided report', function () {
    $id = exclusions('POST', '', exclusionReport())->json('data.id');

    exclusions('DELETE', "/{$id}", ['by' => 'chief@conaf.test'])->assertForbidden();
    exclusions('DELETE', "/{$id}", ['by' => 'analyst@conaf.test'])->assertOk();
    expect(PartnerExclusion::count())->toBe(0);
});

it('exports approved exclusions for the ML service', function () {
    $a = PartnerExclusion::create([...collect(exclusionReport())->except(['by', 'detection'])->all(), 'partner' => 'conaf', 'status' => 'approved', 'reported_by' => 'odlar']);
    PartnerExclusion::create([...collect(exclusionReport())->except(['by', 'detection'])->all(), 'partner' => 'conaf', 'reported_by' => 'odlar']);

    $this->artisan('odlar:partner-exclusions', ['partner' => 'conaf'])->assertSuccessful()
        ->expectsOutputToContain('"id": '.$a->id);
    $this->artisan('odlar:partner-exclusions', ['partner' => 'nobody'])->assertFailed();
});

it('imports proposals once, skipping places already listed', function () {
    $file = tempnam(sys_get_temp_dir(), 'sites');
    file_put_contents($file, json_encode(['sites' => [
        ['lat' => -34.105, 'lon' => -70.455, 'radius_km' => 3, 'label' => 'Caletones', 'status' => 'approved', 'reported_by' => 'CONAF', 'decided_by' => 'ODLAR'],
        ['lat' => -34.106, 'lon' => -70.4564, 'radius_km' => 1.5, 'unit' => 'cl-provincia-de-cachapoal'],
        ['lat' => -32.8031, 'lon' => -70.9536, 'radius_km' => 1, 'evidence' => ['months_active' => 54]],
    ]]));

    $this->artisan('odlar:partner-proposals', ['partner' => 'conaf', 'file' => $file])->assertSuccessful();
    $this->artisan('odlar:partner-proposals', ['partner' => 'conaf', 'file' => $file])->assertSuccessful();

    expect(PartnerExclusion::count())->toBe(2)
        ->and(PartnerExclusion::where('status', 'approved')->value('label'))->toBe('Caletones')
        ->and(PartnerExclusion::where('status', 'pending')->value('evidence'))->toBe(['months_active' => 54]);
});

it('proxies the partner model data from the ML service', function () {
    Http::fake(['*/partners/conaf/risk' => Http::response(['as_of' => '2026-12-10', 'units' => []])]);

    test()->getJson('/api/v1/partners/conaf/model/risk', ['X-Partner-Token' => 'partner-secret'])
        ->assertOk()->assertJsonPath('as_of', '2026-12-10');
    test()->getJson('/api/v1/partners/conaf/model/risk')->assertUnauthorized();
});
