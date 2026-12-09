<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Partner alert endpoints are called only by the partner dashboards' own server: it sends
 * the shared token (PARTNER_TOKEN, else FRONTEND_TOKEN) and has already signed the analyst
 * in. Without a configured token, or for an unknown partner, they do not exist (404).
 */
class PartnerToken
{
    public function handle(Request $request, Closure $next): Response
    {
        $token = (string) (config('odlar.partner_token') ?: config('odlar.frontend_token'));
        $partner = (string) $request->route('partner');
        abort_unless($token !== '' && config("odlar.partners.{$partner}") !== null, 404);
        abort_unless(hash_equals($token, (string) $request->header('X-Partner-Token')), 401);

        return $next($request);
    }
}
