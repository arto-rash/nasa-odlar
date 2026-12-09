<?php

// Messages of the internal alerts of partner dashboards (conaf.odlar.app).
return [
    'subject' => 'ODLAR · Internal alert approved: :region',
    'title' => 'ODLAR · Internal alert: :region',
    'risk' => 'Fire-detection risk for the next 7 days: :level (:probability % chance of above-normal activity). Expected detections: :expected; normal: :normal.',
    'detections' => ':count fire detections on :date.',
    'approved' => 'Approved by :by on :at (Chile time).',
    'note' => 'Analyst note: :note',
    'disclaimer' => 'Internal planning notice, approved by a person. Not an official SENAPRED alert.',
    'open' => 'Open in the dashboard',
    'levels' => ['low' => 'low', 'moderate' => 'moderate', 'high' => 'high', 'very_high' => 'very high', 'extreme' => 'extreme'],
    'linked' => 'Done: this chat will receive :partner\'s approved internal alerts as ":name".',
    'expired' => 'This link has expired or was already used. Make a new one on the dashboard\'s alerts page.',
];
