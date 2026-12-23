# Миниатюра IMPERIAL PVZ

Веб-приложение использует готовые файлы в [assets/store](../assets/store). Для запуска сайта достаточно обычной сборки Docker.

[store.py](store.py) строит в Blender здание с интерьером, дверь на петле, окружение и маркер. [attendant.py](attendant.py) создаёт фигуру сотрудника с подвижными головой, локтем, кистью и веками. Надписи на моделях входят в рендер. При смене фирменного названия замените их в исходниках и пересоберите графику.

## Как обновить графику

Проверено в Linux с Blender 4.3.2, Cycles на CPU, Open Sans ExtraBold из пакета `fonts-open-sans` и ImageMagick 7 с WebP. Из корня репозитория запустите в Bash следующие команды. Для быстрой проверки кадра можно добавить `preview` после `"$out"` в первой команде Blender или после `door` во второй.

```bash
out="$(mktemp -d)"
blender -b --python-exit-code 1 -P artwork/store.py -- "$out"
blender -b --python-exit-code 1 -P artwork/store.py -- "$out" door
blender -b --python-exit-code 1 -P artwork/store.py -- "$out" pin

magick "$out/store.png" -resize 75% -quality 92 assets/store/imperial.webp
magick "$out/pin.png" -quality 91 assets/store/pin.webp
magick montage "$out"/pose-*.png -tile 5x4 -geometry 276x228+0+0 -background none -quality 85 assets/store/greeting.webp
magick montage "$out"/door-*.png -tile 4x4 -geometry 264x396+0+0 -background none -quality 80 assets/store/door.webp
```

[store.js](../scripts/store.js) показывает исходный кадр 1080 × 780 и заменяет на нём только две области. Если изменили камеру или расположение объектов, сверьте границы в Blender с координатами `track` в браузере. При сборке размер кадра уменьшается до 75%. В Blender начало координат кадра внизу слева, у Canvas вверху слева.

| Файл | Координаты на Canvas | Размер одного кадра | Порядок |
| --- | --- | --- | --- |
| greeting.webp | 36, 270 | 276 × 228 | 16 положений руки и головы, затем 4 фазы моргания |
| door.webp | 528, 252 | 264 × 396 | 16 углов открытия двери |
