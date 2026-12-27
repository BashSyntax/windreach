import sharp from 'sharp'

for (const size of [180, 192, 512]) {
  await sharp('public/crest-online.svg', { density: 288 })
    .resize(size, size)
    .png()
    .toFile('public/icon-' + size + '.png')
}
