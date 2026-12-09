<?php

namespace App\Models;

use App\Enums\RiskLevel;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** An alert the system proposed for a watched area, and what the partner's analyst decided. */
class PartnerAlert extends Model
{
    public const PROPOSED = 'proposed';

    public const APPROVED = 'approved';

    public const DISMISSED = 'dismissed';

    public const RISK = 'risk';

    public const DETECTIONS = 'detections';

    protected $fillable = ['partner', 'watch_id', 'region_id', 'kind', 'as_of', 'level', 'probability', 'evidence', 'status', 'decided_by', 'decided_at', 'note'];

    protected $attributes = ['status' => self::PROPOSED];

    protected function casts(): array
    {
        return [
            'as_of' => 'date',
            'level' => RiskLevel::class,
            'probability' => 'float',
            'evidence' => 'array',
            'decided_at' => 'datetime',
        ];
    }

    public function watch(): BelongsTo
    {
        return $this->belongsTo(PartnerWatch::class, 'watch_id');
    }

    public function region(): BelongsTo
    {
        return $this->belongsTo(Region::class);
    }

    public function deliveries(): HasMany
    {
        return $this->hasMany(PartnerDelivery::class, 'alert_id');
    }

    /** The region's page on the partner's dashboard. */
    public function url(): string
    {
        return rtrim((string) config("odlar.partners.{$this->partner}.url"), '/').'/region/'.$this->region->slug;
    }
}
