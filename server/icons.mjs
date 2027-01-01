import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'

// Draw the Windreach winged crest on opaque obsidian. The maskable hexagon
// fits inside Android's central 80% safe circle, including its outer rim.
await mkdir('public/icons', { recursive: true })
for (const [name, size, scale] of [
  ['icon-192', 192, 1],
  ['icon-512', 512, 1],
  ['apple-touch-icon', 180, 0.94],
  ['icon-maskable-512', 512, 0.82],
]) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="1024" height="1024">
    <defs>
      <linearGradient id="brass" x2="0" y2="1">
        <stop stop-color="#fff1bd"/><stop offset=".37" stop-color="#e9af4f"/>
        <stop offset=".6" stop-color="#ffdd8c"/><stop offset="1" stop-color="#965421"/>
      </linearGradient>
      <radialGradient id="core"><stop stop-color="#493021"/><stop offset="1" stop-color="#100d0a"/></radialGradient>
      <path id="wing" d="M253 374 206 247 79 153 116 224 191 267 130 246 163 303 207 320 174 314 195 345Z"/>
    </defs>
    <path fill="#120e0a" d="M0 0H512V512H0Z"/>
    <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
      <path fill="url(#core)" stroke="url(#brass)" stroke-width="12" d="M256 26 455 141V371L256 486 57 371V141Z"/>
      <path fill="none" stroke="#926539" stroke-width="4" d="M256 44 439 151V361L256 468 73 361V151Z"/>
      <g fill="url(#brass)">
        <use href="#wing"/><use href="#wing" transform="translate(512) scale(-1 1)"/>
        <path d="M256 76 269 138 297 165 333 121 323 193 287 232 271 289 256 319 241 289 225 232 189 193 179 121 215 165 243 138Z"/>
      </g>
      <path fill="#1b110a" d="M207 183 242 200 234 215ZM305 183 270 200 278 215Z"/>
      <path fill="#79ede6" d="M256 152 272 190 256 232 240 190ZM256 371 271 398 256 434 241 398Z"/>
      <path fill="#fffbe4" d="M256 152V232L240 190ZM256 371V434L241 398Z"/>
    </g>
  </svg>`
  await sharp(Buffer.from(svg))
    .resize(size, size)
    .png()
    .toFile('public/icons/' + name + '.png')
}
