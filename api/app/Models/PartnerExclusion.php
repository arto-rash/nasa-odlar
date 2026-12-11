<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/** A place (every date, or one day) a partner takes out of its fire record. */
class PartnerExclusion extends Model
{
    public const PENDING = 'pending';

    public const APPROVED = 'approved';

    public const REJECTED = 'rejected';

    public const SCOPES = ['all', 'day'];

    public const REASONS = ['industry', 'mine', 'flare', 'volcano', 'burn', 'persistent', 'other'];

    protected $fillable = [
        'partner', 'lat', 'lon', 'radius_km', 'scope', 'date', 'reason', 'label', 'comment', 'unit',
        'detection', 'evidence', 'source', 'status', 'reported_by', 'decided_by', 'decided_at', 'note',
    ];

    protected $attributes = ['source' => 'partner', 'status' => self::PENDING];

    protected function casts(): array
    {
        return [
            'lat' => 'float',
            'lon' => 'float',
            'radius_km' => 'float',
            'date' => 'date',
            'detection' => 'array',
            'evidence' => 'array',
            'decided_at' => 'datetime',
        ];
    }

    /** What the ML service needs (odlar/partners/exclusions.py). */
    public function forModel(): array
    {
        return [
            'id' => $this->id,
            'label' => $this->label ?? '',
            'lat' => $this->lat,
            'lon' => $this->lon,
            'radius_km' => $this->radius_km,
            'scope' => $this->scope,
            'date' => $this->date?->toDateString(),
            'reason' => $this->reason,
        ];
    }
}
