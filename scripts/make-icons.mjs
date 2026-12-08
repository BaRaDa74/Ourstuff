import sharp from 'sharp'

const outputs = [
  ['public/icon-192.png', 192],
  ['public/icon-512.png', 512],
  ['public/icon-1024.png', 1024],
  ['public/apple-touch-icon.png', 180],
]

for (const [file, size] of outputs) {
  await sharp('public/icon.svg').resize(size, size).png().toFile(file)
  console.log('wrote', file)
}
