<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** One message of an approved partner alert to one recipient, and how it went. */
class PartnerDelivery extends Model
{
    protected $fillable = ['alert_id', 'recipient_id', 'channel', 'to', 'status', 'error'];
}
