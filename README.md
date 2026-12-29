# Via Eolica — оригинални кадастрални имоти / Original cadastral parcels

## Състояние / Status

Пълен набор спрямо предоставения национален каталог: 28 области, 5104 кадастрални землища (ЕКАТТЕ), 5127 оригинални ZIP архива, 14032789 пространствени записа и 8567 gzip файла. Всички изходни архиви имат записана SHA-256 сума. `manifest.json` е окончателно проверен и `ready=true`. Това не променя или публикува основната карта.

Complete coverage of the supplied national catalogue: 28 provinces, 5104 distinct cadastral EKATTEs, 5127 original ZIP archives, 14032789 spatial records and 8567 gzip files. All source archives have recorded SHA-256 checksums. The verified manifest is marked `ready=true`. This does not change or deploy the live map.

Геометриите са преобразувани от оригиналния Shapefile на КАИС чрез GDAL в WGS84 (EPSG:4326), без опростяване на контурите. Клонът съдържа преобразувани геометрии, а не оригинални архиви или връзки към Google Drive. Не се публикуват кадастрални данни за собственици.

The KAIS Shapefile polygon coordinates are transformed to WGS84 (EPSG:4326) with GDAL, without geometry simplification. The branch contains processed geometries, not original ZIP archives or Google Drive links, and does not publish cadastral owner information.

## Формат / Format

- `manifest.json` — географски индекс, брой, статус и SHA-256 на частите / geographic index, counts, status and part SHA-256.
- `parts/k_<EKATTE>_<part>.geojsonl.gz` — един GeoJSON Feature на ред / one GeoJSON Feature per line.
- `national-validation.json` — окончателна проверка на каталога, инвентара и ранните изходни архиви / final catalogue, inventory and early-source verification.

## Ограничения / Limitations

Оригиналните данни имат 8 дефектни текстови атрибута, отбелязани в индекса. За гр. София, ЕКАТТЕ 68134, са запазени два различни изходни записа с един и същ идентификатор 68134.1505.24; броят на пространствените записи не е гарантиран брой уникални идентификатори. Картата не заменя актуална справка в официалната КАИС.

The original data contain 8 malformed text attributes, recorded in the index. Sofia city, EKATTE 68134, includes two distinct source records with the same identifier 68134.1505.24; the feature count is not guaranteed to be a unique-identifier count. This dataset does not replace an up-to-date official KAIS enquiry.

Код / Code: `main`, `scripts/build_owner_cadastre_shards.py` and the cadastral import workflows.
