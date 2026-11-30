import type { Metadata } from "next";
import { Card } from "@/components/conaf/ui";
import { getT } from "@/lib/conaf/server";

export const metadata: Metadata = { title: "Metodología" };

type Section = { title: string; items: string[] };

const ES: { lead: string; sections: Section[] } = {
  lead: "Qué mide ODLAR, cómo se compara con las estadísticas de CONAF y dónde están sus límites. Preferimos que estos puntos se conozcan antes de cualquier cruce con sus bases de datos.",
  sections: [
    {
      title: "Qué mide",
      items: [
        "Focos de calor detectados por satélite (NASA FIRMS): MODIS (Terra y Aqua, desde noviembre de 2000) y VIIRS (Suomi NPP desde 2012, NOAA-20 y NOAA-21).",
        "VIIRS detecta cerca de cuatro veces más focos que MODIS. Unir las dos series sin corregir crea un falso aumento desde 2012. ODLAR calibra los años MODIS a la escala de VIIRS Suomi NPP y continúa la serie con NOAA-20 desde que Suomi NPP dejó de entregar datos (2 de noviembre de 2026).",
        "Antes de 2012 cada valor tiene un rango de incertidumbre (más claro en el calendario). Desde 2012 la serie es VIIRS directo.",
        "Se excluyen las fuentes de calor industriales: FIRMS las marca (tipo distinto de vegetación) y ODLAR además elimina celdas de ~1 km calientes en más del 20% de los meses (fundiciones, refinerías, plantas de celulosa).",
      ],
    },
    {
      title: "Regiones y temporadas",
      items: [
        "Las unidades de ODLAR en Chile son las 56 provincias. Cada región es la suma de sus provincias, con los límites actuales (Ñuble con Diguillín, Itata y Punilla).",
        "La Provincia de Valparaíso no es la Región de Valparaíso: la región suma siete provincias continentales. Isla de Pascua se informa aparte.",
        "La temporada va del 1 de julio al 30 de junio, como en CONAF. Las semanas empiezan en lunes; una semana pertenece a la temporada en que cae su lunes.",
        "Al sumar provincias también se suman sus rangos: es un rango conservador para la región.",
      ],
    },
    {
      title: "Cómo se compara con CONAF",
      items: [
        "CONAF cuenta incendios y superficie afectada; ODLAR cuenta focos de calor. No son la misma unidad y no deben leerse como número de incendios ni como hectáreas.",
        "Lo comparable es qué temporadas fueron peores. Con las estadísticas públicas de CONAF (temporadas 2001-2002 a 2023-2024), la concordancia de rangos con la superficie afectada es 0,67 en Biobío, 0,86 en Valparaíso y 0,59 en Ñuble; con datos satelitales brutos, sin corregir, es 0,47, 0,28 y 0,25.",
        "Con el número de incendios la relación es casi nula: la mayoría de los incendios que registra CONAF son pequeños (menos de 1 ha) y muchos ocurren cerca de zonas urbanas, donde el satélite no los ve.",
        "Las grandes catástrofes aparecen en la semana correcta: la tormenta de fuego de enero de 2017, los megaincendios de febrero de 2023, los incendios de Viña del Mar de diciembre de 2022 y febrero de 2024, y los de Penco y Lirquén de enero de 2026.",
      ],
    },
    {
      title: "Limitaciones conocidas",
      items: [
        "Incendios de interfaz urbano-forestal muy rápidos: el satélite pasa pocas veces al día. El incendio de Viña del Mar de febrero de 2024 quemó gran parte de la superficie de esa temporada en pocas horas; ODLAR la ubica solo cerca del 8.º lugar entre 23 temporadas.",
        "En Biobío la superficie afectada se triplicó después de 2012, sobre todo por los megaincendios; los focos de ODLAR se mantienen casi estables fuera de esos años. Los focos no crecen en proporción a la superficie.",
        "Las quemas autorizadas (agrícolas y de desechos forestales) se detectan como focos, pero CONAF no las cuenta como incendios. Por eso ODLAR muestra actividad en marzo a mayo en Biobío y en meses de baja ocurrencia.",
        "Nubes y humo denso pueden ocultar focos; el píxel de VIIRS es de 375 m y el de MODIS de 1 km.",
      ],
    },
    {
      title: "Próximos pasos con datos de CONAF",
      items: [
        "Separar focos de incendio de focos de quema autorizada, aprendiendo de los incendios registrados por CONAF y de los avisos de quema.",
        "Estimar superficie afectada (ha) con su rango a partir de los focos, la potencia radiativa y la duración, validada con la superficie de CONAF y cicatrices Landsat (CR2, MapBiomas Fuego).",
        "Un modelo de riesgo para Chile entrenado con los incendios de CONAF, que incluya caminos, interfaz urbano-forestal y población, evaluado en temporadas que el modelo nunca vio.",
        "Para esto, lo más valioso sería el registro de incendios desde 2018 con fecha, hora, coordenadas, superficie y causa, y el registro de quemas autorizadas.",
        "Todo ajuste específico para Chile se mostrará como una capa aparte, identificada como calibrada con CONAF. La serie satelital mundial no cambia.",
      ],
    },
  ],
};

const EN: typeof ES = {
  lead: "What ODLAR measures, how it compares with CONAF's statistics, and where its limits are. We would rather these points are known before any match against your databases.",
  sections: [
    {
      title: "What it measures",
      items: [
        "Satellite fire detections (NASA FIRMS): MODIS (Terra and Aqua, from November 2000) and VIIRS (Suomi NPP from 2012, NOAA-20 and NOAA-21).",
        "VIIRS detects about four times as many fires as MODIS. Joining the two uncorrected creates a false rise from 2012. ODLAR calibrates the MODIS years to the VIIRS Suomi NPP scale and continues the series from NOAA-20 since Suomi NPP stopped delivering data (2 November 2026).",
        "Before 2012 each value has an uncertainty range (lighter in the calendar). From 2012 the series is VIIRS directly.",
        "Industrial heat sources are excluded: FIRMS flags them (non-vegetation type) and ODLAR also removes ~1 km cells that are hot in more than 20% of months (smelters, refineries, pulp mills).",
      ],
    },
    {
      title: "Regions and seasons",
      items: [
        "ODLAR's units in Chile are the 56 provinces. Each region is the sum of its provinces, on today's boundaries (Ñuble with Diguillín, Itata and Punilla).",
        "The Province of Valparaíso is not the Valparaíso Region: the region adds up seven mainland provinces. Easter Island is reported separately.",
        "The season runs from 1 July to 30 June, as at CONAF. Weeks start on Monday; a week belongs to the season its Monday falls in.",
        "When provinces are added, their ranges are added too: a conservative range for the region.",
      ],
    },
    {
      title: "How it compares with CONAF",
      items: [
        "CONAF counts fires and area burned; ODLAR counts fire detections. They are not the same unit and must not be read as number of fires or hectares.",
        "What is comparable is which seasons were worse. Against CONAF's public statistics (seasons 2001-2002 to 2023-2024), rank agreement with area burned is 0.67 in Biobío, 0.86 in Valparaíso and 0.59 in Ñuble; with raw, uncorrected satellite data it is 0.47, 0.28 and 0.25.",
        "Against the number of fires there is almost no relation: most fires CONAF records are small (under 1 ha) and many are near towns, where the satellite does not see them.",
        "The great disasters appear in the right week: the January 2017 firestorm, the February 2023 megafires, the Viña del Mar fires of December 2022 and February 2024, and the Penco and Lirquén fires of January 2026.",
      ],
    },
    {
      title: "Known limitations",
      items: [
        "Very fast wildland-urban interface fires: the satellite passes only a few times a day. The February 2024 Viña del Mar fire burned much of that season's area in a few hours; ODLAR ranks that season only about 8th of 23.",
        "In Biobío the area burned tripled after 2012, mostly because of the megafires; ODLAR's detections stay nearly flat outside those years. Detections do not grow in proportion to area.",
        "Authorised burns (farm and forestry debris) are detected, but CONAF does not count them as fires. This is why ODLAR shows activity from March to May in Biobío and in low-occurrence months.",
        "Clouds and thick smoke can hide fires; the VIIRS pixel is 375 m and the MODIS pixel 1 km.",
      ],
    },
    {
      title: "Next steps with CONAF data",
      items: [
        "Separate wildfire detections from authorised-burn detections, learning from the fires CONAF recorded and from burn notices.",
        "Estimate area burned (ha) with its range from detections, radiative power and duration, validated against CONAF's area and Landsat burn scars (CR2, MapBiomas Fuego).",
        "A risk model for Chile trained on CONAF's fires, including roads, the wildland-urban interface and population, evaluated on seasons the model never saw.",
        "For this, the most valuable data would be the fire record since 2018 with date, time, coordinates, area and cause, and the record of authorised burns.",
        "Any Chile-specific adjustment will be shown as a separate layer, labelled as calibrated with CONAF. The worldwide satellite series does not change.",
      ],
    },
  ],
};

export default async function ConafMethod() {
  const { lang, t } = await getT();
  const c = lang === "es" ? ES : EN;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-[30px] leading-tight sm:text-[36px]">{t.method.title}</h1>
        <p className="mt-2 max-w-[80ch] text-[14.5px] text-dim">{c.lead}</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {c.sections.map((s) => (
          <Card key={s.title} title={s.title}>
            <ul className="space-y-2.5 text-[14px] leading-relaxed text-dim">
              {s.items.map((it, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="mt-2 size-1.5 shrink-0 rounded-full bg-ember-400" />
                  <span>{it}</span>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}
