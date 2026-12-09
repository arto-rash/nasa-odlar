<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** Someone inside the partner an approved alert goes to: an e-mail address or a Telegram chat. */
class PartnerRecipient extends Model
{
    public const EMAIL = 'email';

    public const TELEGRAM = 'telegram';

    protected $fillable = ['partner', 'name', 'channel', 'email', 'locale', 'active', 'created_by'];

    protected $hidden = ['telegram_link_token'];

    protected $attributes = ['active' => true, 'locale' => 'es'];

    protected function casts(): array
    {
        return [
            'active' => 'boolean',
            'telegram_chat_id' => 'integer',
            'telegram_link_expires_at' => 'datetime',
        ];
    }

    /** Whether a message can reach it now (a Telegram chat must be linked first). */
    public function reachable(): bool
    {
        return $this->active && ($this->channel === self::EMAIL ? filled($this->email) : $this->telegram_chat_id !== null);
    }
}
