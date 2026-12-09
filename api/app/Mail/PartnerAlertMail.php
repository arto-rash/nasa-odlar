<?php

namespace App\Mail;

use App\Models\PartnerAlert;
use App\Services\PartnerAlerts;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

/** An approved partner alert to one internal recipient (plain text: it is read on phones). */
class PartnerAlertMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(public PartnerAlert $alert, string $locale)
    {
        $this->locale($locale);
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: __('partner.subject', ['region' => $this->alert->region->name_en], $this->locale));
    }

    public function content(): Content
    {
        return new Content(
            text: 'mail.partner-alert-text',
            with: [
                'body' => PartnerAlerts::text($this->alert, $this->locale),
                'open' => __('partner.open', [], $this->locale),
                'url' => $this->alert->url(),
            ],
        );
    }
}
