<?php

// Mensajes de las alertas internas de paneles de socios (conaf.odlar.app). Español formal de Chile.
return [
    'subject' => 'ODLAR · Alerta interna aprobada: :region',
    'title' => 'ODLAR · Alerta interna: :region',
    'risk' => 'Riesgo de focos de calor en los próximos 7 días: :level (:probability % de probabilidad de actividad sobre lo normal). Focos esperados: :expected; lo normal: :normal.',
    'detections' => ':count focos de calor detectados el :date.',
    'approved' => 'Aprobada por :by el :at (hora de Chile).',
    'note' => 'Nota del analista: :note',
    'disclaimer' => 'Aviso interno de apoyo a la planificación, aprobado por una persona. No es una alerta oficial de SENAPRED.',
    'open' => 'Abrir en el panel',
    'levels' => ['low' => 'bajo', 'moderate' => 'moderado', 'high' => 'alto', 'very_high' => 'muy alto', 'extreme' => 'extremo'],
    'linked' => 'Listo: este chat recibirá las alertas internas aprobadas de :partner como «:name».',
    'expired' => 'Este enlace venció o ya fue usado. Genere uno nuevo en la página de alertas del panel.',
];
