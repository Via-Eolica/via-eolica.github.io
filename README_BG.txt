VIA EOLICA — JICA Water (исторически данни)

Тези части са създадени от оригиналния ZIP, който съдържа Via_Eolica_JICA_Water_Validated.gpkg.
Частите НЕ са самостоятелни GeoPackage файлове.

1. Качете part001, part002, part003, manifest.json и RESTORE_JICA.ps1 през GitHub Add file > Upload files.
2. За възстановяване: изтеглете всичките части в една папка с manifest.json и RESTORE_JICA.ps1.
3. В PowerShell изпълнете в тази папка: powershell -ExecutionPolicy Bypass -File .\RESTORE_JICA.ps1
4. Скриптът ще възстанови ZIP, ще го разархивира и ще сравни SHA256 на оригиналния GPKG.

Важно: ако публикувате частите в публичен GitHub репозиторий, те стават публично достъпни, макар да са разделени. Преди качване проверете правата за разпространение.
GitHub Pages не може директно да показва тези части като картни слоеве. Трябва отделен механизъм за възстановяване или публикуване на слоевете.
