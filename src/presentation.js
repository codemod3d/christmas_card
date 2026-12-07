import { backdrops, drawBackdrop } from './backdrops.js'

function wrap(ctx, text, width) {
  if (!text) return []
  const lines = []
  for (const paragraph of text.split('\n')) {
    let line = ''
    for (const character of paragraph) {
      if (line && ctx.measureText(line + character).width > width) {
        lines.push(line.trimEnd())
        line = character.trimStart()
      } else {
        line += character
      }
    }
    lines.push(line)
  }
  return lines
}

function cardCanvas(photo, card) {
  const canvas = document.createElement('canvas')
  const width = 1600
  const inset = 56
  const sceneWidth = width - inset * 2
  const sceneHeight = sceneWidth * photo.height / photo.width
  const ctx = canvas.getContext('2d')
  const sans = '48px system-ui, sans-serif'
  ctx.font = sans
  const to = wrap(ctx, card.to, sceneWidth - 100)
  const message = wrap(ctx, card.message, sceneWidth - 100)
  const from = wrap(ctx, card.from, sceneWidth - 100)
  const lineHeight = 68
  const sceneTop = 190 + to.length * lineHeight
  canvas.width = width
  canvas.height = Math.ceil(sceneTop + sceneHeight + 86 + (message.length + from.length) * lineHeight)
  ctx.fillStyle = '#fbf5e8'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#26523c'
  ctx.font = 'bold 104px Georgia, serif'
  ctx.fillText('Merry Christmas', width / 2, 108)
  ctx.font = sans
  to.forEach((line, index) => ctx.fillText(line, width / 2, 184 + index * lineHeight))
  ctx.drawImage(photo, inset, sceneTop, sceneWidth, sceneHeight)
  let y = sceneTop + sceneHeight + 65
  for (const line of message) {
    ctx.fillText(line, width / 2, y)
    y += lineHeight
  }
  ctx.font = 'bold 48px system-ui, sans-serif'
  for (const line of from) {
    ctx.fillText(line, width / 2, y)
    y += lineHeight
  }
  return canvas
}

function download(canvas, name) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('PNG export returned no image'))
        return
      }
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = name
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
      resolve()
    }, 'image/png')
  })
}

export function createPresentation({ changeMode, renderTree }) {
  const section = document.querySelector('#presentation')
  const edit = document.querySelector('.app')
  const title = document.querySelector('#presentation-title')
  const back = document.querySelector('#presentation-back')
  const preview = document.querySelector('#card-preview')
  const save = document.querySelector('#download-png')
  const options = document.querySelector('#presentation-options')
  const status = document.querySelector('#presentation-status')
  const background = document.querySelector('#photo-background')
  const backdrop = document.querySelector('#backdrop')
  const stage = document.querySelector('#presentation-stage')
  const input = {
    to: document.querySelector('#recipient'),
    message: document.querySelector('#message'),
    from: document.querySelector('#sender'),
  }
  const cardText = Object.fromEntries(Object.keys(input).map((key) => [key, document.querySelector(`#card-${key}`)]))
  const backgrounds = { photo: 'village', card: 'home' }
  let mode = 'editor'
  let saving = false
  let launcher
  const currentBackground = () => mode === 'photo' ? backgrounds.photo : backgrounds.card

  function cardData() {
    const to = input.to.value.trim()
    const from = input.from.value.trim()
    return { to: to ? `To. ${to}` : '', message: input.message.value.trim(), from: from ? `From. ${from}` : '' }
  }

  function updateText() {
    for (const [key, value] of Object.entries(cardData())) {
      cardText[key].textContent = value
      cardText[key].hidden = !value
    }
  }

  function updateBackground() {
    background.value = currentBackground()
    drawBackdrop(backdrop.getContext('2d'), currentBackground(), backdrop.width, backdrop.height)
  }

  function show(next) {
    const previous = mode
    mode = next
    section.dataset.mode = next
    section.hidden = next === 'editor'
    edit.hidden = next !== 'editor'
    preview.hidden = next !== 'compose'
    save.hidden = next !== 'photo' && next !== 'recipient'
    options.hidden = next === 'recipient'
    status.hidden = true
    if (next !== 'editor') {
      title.textContent = { photo: '사진 촬영', compose: '크리스마스 카드', recipient: '받는 사람 화면' }[next]
      back.textContent = next === 'recipient' ? '카드 작성으로' : '트리 꾸미기로'
      updateText()
      updateBackground()
    }
    changeMode(next, previous, stage)
    window.scrollTo(0, 0)
    if (next === 'editor') launcher?.focus()
    else title.focus({ preventScroll: true })
  }

  for (const { id, label } of backdrops) background.add(new Option(label, id))
  background.addEventListener('change', () => {
    backgrounds[mode === 'photo' ? 'photo' : 'card'] = background.value
    updateBackground()
  })
  for (const field of Object.values(input)) field.addEventListener('input', updateText)
  preview.addEventListener('click', () => show('recipient'))
  back.addEventListener('click', () => show(mode === 'recipient' ? 'compose' : 'editor'))
  save.addEventListener('click', async () => {
    if (saving) return
    saving = true
    save.disabled = true
    status.hidden = true
    try {
      const photo = document.createElement('canvas')
      photo.width = 2048
      photo.height = 1536
      const ctx = photo.getContext('2d')
      drawBackdrop(ctx, currentBackground(), photo.width, photo.height)
      renderTree(ctx, photo.width, photo.height)
      if (mode === 'photo') await download(photo, 'christmas-tree.png')
      else await download(cardCanvas(photo, cardData()), 'christmas-card.png')
    } catch (error) {
      status.textContent = 'PNG를 저장하지 못했어요. 다시 시도해 주세요.'
      status.hidden = false
      console.error(error)
    } finally {
      saving = false
      save.disabled = false
    }
  })

  return {
    open(next, button) {
      if (mode !== 'editor') return
      launcher = button
      show(next)
    },
    back() {
      if (mode !== 'editor') show(mode === 'recipient' ? 'compose' : 'editor')
    },
  }
}
