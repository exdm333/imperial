# Миниатюры IMPERIAL PVZ

Веб-приложение использует готовые файлы в [assets/store](../assets/store) и [panel](../panel). Для запуска сайта достаточно обычной сборки Docker.

[store.py](store.py) строит в Blender здание с интерьером, дверь на петле, окружение и маркер. [attendant.py](attendant.py) создаёт фигуру сотрудника с подвижными головой, локтем, кистью и веками. [access.py](access.py) использует портрет того же сотрудника на пропуске и моделирует считыватель и замок. Надписи на моделях входят в рендер. При смене фирменного названия замените их в исходниках и пересоберите графику.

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

## Пропуск на странице входа

Чтобы обновить только пропуск, запустите следующие команды в корне проекта. Для пробного рендера добавьте `preview` после `"$out"` в команде Blender. В этом режиме создаются два кадра с закрытым и открытым замком.

```bash
out="$(mktemp -d)"
blender -b --python-exit-code 1 -P artwork/access.py -- "$out"
magick "$out/access.png" -resize 75% -quality 92 panel/access.webp
magick montage "$out"/frame-*.png -tile 7x4 -geometry 234x261+0+0 -background none -quality 84 panel/shackle.webp
```

## Модели инструментов на главной

[tools.py](tools.py) собирает три отдельные сцены с общим светом и материалами ПВЗ. Для чек-листа смены это планшет с ручкой, для генератора штрихкодов — сканер с посылкой, для тренажёра ячеек — стеллаж с четырьмя номерами. Полосы на упаковке служат декором и не содержат данных заказов.

Чтобы получить миниатюры 480 × 480 с прозрачным фоном, запустите в корне проекта

```bash
out="$(mktemp -d)"
for model in checklist scanner shelf; do
  blender -b --python-exit-code 1 -P artwork/tools.py -- "$out" "$model" &&
    magick "$out/$model.png" -resize 480x480 -quality 92 "assets/store/$model.webp"
done
```

Для быстрой проверки одной модели можно выполнить `blender -b -P artwork/tools.py -- "$out" scanner preview`.

## Сцены об академии

[academy.py](academy.py) строит две пары моделей для раздела «Как проходит обучение». Для каждой пары используется общая камера. Книги и шапочка, сертификат и кубок сохраняются отдельными слоями, чтобы в браузере можно было двигать предметы независимо. Сцена практики использует модель сканера из [tools.py](tools.py).

```bash
out="$(mktemp -d)"
for model in books cap diploma trophy; do
  blender -b --python-exit-code 1 -P artwork/academy.py -- "$out" "$model" &&
    magick "$out/$model.png" -resize 680x680 -quality 92 "assets/store/$model.webp"
done
```

Сохраняйте прозрачные поля вокруг каждого предмета. От них зависят совмещение слоёв и положение теней в [academy.css](../styles/academy.css).

## Подъём по лестнице

[stairs.py](stairs.py) использует модель сотрудника из [attendant.py](attendant.py). Для подъёма у него двигаются колени, плечи и локти. Пока одна нога находится на ступени, другая поднимается над краем следующей ступени. За два шага модель возвращается в исходную позу.

```bash
out="$(mktemp -d)"
blender -b --python-exit-code 1 -P artwork/stairs.py -- "$out"
magick "$out/walk-00.png" -quality 91 assets/store/walker.webp
magick montage "$out"/walk-*.png -tile 8x4 -geometry 256x384+0+0 -background none -quality 86 assets/store/walk.webp
```

Для быстрой проверки добавьте `preview` после `"$out"` в команде Blender. Получатся восемь пробных кадров. Для сайта нужны все 32 кадра, по 16 на каждый шаг. В первом кадре на ступень встаёт ближняя к камере нога, в семнадцатом — дальняя. Этот же первый кадр используется отдельно при отключённой анимации.

Размер кадра 256 × 384 пикселя. Центр опорной ступени в начале шага расположен в точке (128, 304), отсчёт от левого верхнего угла. В проекции камеры сдвиг на одну ступень составляет 70,34 пикселя вправо и 25,2 пикселя вверх. При изменении камеры или длины шага обновите и геометрию лестницы в браузере.

## Анимация в браузере

[scene.js](../panel/scene.js) показывает исходный кадр размером 1080 × 780 для ПВЗ и 810 × 675 для пропуска. Поверх него меняются только подвижные области. Цикл повторяется, пока сцена видна. При сокращении движения и в режиме экономии трафика загружается статичный вариант.

Порядок кадров и длительность пауз заданы в [store.js](../scripts/store.js) и [login.js](../panel/login.js). Если изменили камеру или расположение объектов, сверьте границы в Blender с координатами `layers` в браузере. При сборке размер кадра уменьшается до 75%. В Blender начало координат кадра внизу слева, у Canvas вверху слева.

| Файл | Координаты на Canvas | Размер одного кадра | Порядок |
| --- | --- | --- | --- |
| greeting.webp | 36, 270 | 276 × 228 | 16 положений руки и головы, затем 4 фазы моргания |
| door.webp | 528, 252 | 264 × 396 | 16 углов открытия двери |
| shackle.webp | 414, 135 | 234 × 261 | 24 положения дужки замка |
| shackle.webp | 180, 144 | 234 × 261 | 4 фазы моргания с 25-го кадра |
