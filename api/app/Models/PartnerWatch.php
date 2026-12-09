<?php

namespace App\Models;

use App\Enums\RiskLevel;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** An area a partner watches: a region, and what should make the system propose an alert. */
class PartnerWatch extends Model
{
    protected $fillable = ['partner', 'region_id', 'risk_threshold', 'detections_min', 'created_by', 'active'];

    protected $attributes = ['active' => true];

    protected function casts(): array
    {
        return [
            'risk_threshold' => RiskLevel::class,
            'detections_min' => 'integer',
            'active' => 'boolean',
        ];
    }

    public function region(): BelongsTo
    {
        return $this->belongsTo(Region::class);
    }

    public function alerts(): HasMany
    {
        return $this->hasMany(PartnerAlert::class, 'watch_id');
    }
}
