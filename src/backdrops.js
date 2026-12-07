export const backdrops = [
  { id: 'village', label: '눈 내리는 겨울 마을' },
  { id: 'home', label: '따뜻한 크리스마스 실내' },
  { id: 'forest', label: '신비로운 겨울 숲' },
  { id: 'studio', label: '심플한 밝은 스튜디오' },
]

function fill(ctx, color, x, y, width, height) {
  ctx.fillStyle = color
  ctx.fillRect(x, y, width, height)
}

function path(ctx, color, points) {
  ctx.fillStyle = color
  ctx.beginPath()
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y))
  ctx.closePath()
  ctx.fill()
}

function ellipse(ctx, color, x, y, rx, ry = rx) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI)
  ctx.fill()
}

function gradient(ctx, from, to, start = 0, end = 750) {
  const color = ctx.createLinearGradient(0, start, 0, end)
  color.addColorStop(0, from)
  color.addColorStop(1, to)
  return color
}

function snow(ctx, count, alpha = 0.7) {
  ctx.save()
  ctx.globalAlpha = alpha
  for (let i = 0; i < count; i++) {
    ellipse(ctx, '#fff9eb', (97 + i * 433) % 1000, (42 + i * 199) % 665, 1 + i % 4 * 0.65)
  }
  ctx.restore()
}

function pine(ctx, x, y, height, color) {
  fill(ctx, color, x - height * .035, y - height * .31, height * .07, height * .31)
  for (let i = 0; i < 3; i++) {
    const top = y - height + i * height * .22
    const half = height * (.13 + i * .055)
    path(ctx, color, [[x,top], [x-half,top+height*.47], [x+half,top+height*.47]])
  }
}

function house(ctx, x, y, w, h, color) {
  fill(ctx, color, x, y-h*.68, w, h*.68)
  path(ctx, '#556481', [[x-10,y-h*.64],[x+w/2,y-h],[x+w+10,y-h*.64]])
  path(ctx, '#f5f6f8', [[x-13,y-h*.67],[x+w/2,y-h*1.04],[x+w+12,y-h*.67],[x+w+2,y-h*.62],[x+w/2,y-h*.95],[x,y-h*.62]])
  fill(ctx, '#ffe0a2', x+w*.18, y-h*.48, w*.18, h*.18)
  fill(ctx, '#ffe9b6', x+w*.65, y-h*.48, w*.18, h*.18)
}

const scenes = {
  village(ctx) {
    fill(ctx, gradient(ctx,'#33496b','#a5b5cd',0,540), 0,0,1000,750)
    ellipse(ctx, '#f8edd2', 758,132,47)
    path(ctx, '#9eacc1', [[0,468],[0,327],[125,236],[250,380],[390,282],[523,435],[715,331],[871,243],[1000,378],[1000,531]])
    ellipse(ctx, '#d2dce8', 505,720,716,263)
    for (const [x, y, h] of [[33,498,126],[139,526,91],[241,500,66],[748,492,78],[859,519,112],[982,505,139]]) pine(ctx,x,y,h,'#71879b')
    house(ctx, 54, 520, 91, 121, '#a77171')
    house(ctx, 157, 514, 76, 101, '#7d8da4')
    house(ctx, 797, 523, 86, 109, '#9f7277')
    house(ctx, 898, 531, 71, 127, '#71869f')
    ellipse(ctx, '#e8edf3', 518,766,671,191)
    ellipse(ctx, '#f3f6fa', 487,738,421,104)
    snow(ctx, 92)
  },
  home(ctx) {
    fill(ctx, gradient(ctx,'#644641','#bf8a6d',0,517),0,0,1000,750)
    for (let x=15; x<1000; x+=86) fill(ctx,'#815950',x,0,2,510)
    fill(ctx,'#513734',0,490,1000,20)
    fill(ctx,gradient(ctx,'#987055','#50372f',500,750),0,510,1000,240)
    for (let x=-1100; x<2200; x+=196) path(ctx,'#77533f',[[500+(x-500)*.22,510],[502+(x-500)*.22,510],[x+4,750],[x,750]])
    fill(ctx,'#5a3c34',706,85,227,282)
    fill(ctx,gradient(ctx,'#354765','#677898',95,351),718,95,203,256)
    ellipse(ctx,'#eae1c7',859,145,25)
    fill(ctx,'#6e5047',814,95,9,256)
    fill(ctx,'#6e5047',718,213,203,9)
    fill(ctx,'#b08975',47,315,244,195)
    fill(ctx,'#69493f',81,356,177,154)
    fill(ctx,'#382f34',105,370,128,140)
    ellipse(ctx,'#c46e4a',165,475,42,20)
    path(ctx,'#ffd185',[[134,478],[147,449],[158,457],[171,422],[183,458],[197,451],[203,477]])
    fill(ctx,'#69473b',34,304,266,15)
    ellipse(ctx,'#7c3f42',502,694,320,70)
    ellipse(ctx,'#985658',502,694,275,53)
  },
  forest(ctx) {
    fill(ctx,gradient(ctx,'#302e59','#8492b0',0,590),0,0,1000,750)
    const glow = ctx.createRadialGradient(504,230,25,504,230,430)
    glow.addColorStop(0,'#b7c9dc')
    glow.addColorStop(1,'#889bb500')
    fill(ctx,glow,0,0,1000,680)
    for (let i=0; i<13; i++) pine(ctx,12+i*84,493+(i%3)*7,156+(i%5)*27,'#75829e')
    ellipse(ctx,'#aab8ce',500,747,650,285)
    for (const [x,y,h] of [[4,636,468],[108,594,384],[214,537,263],[782,540,258],[880,611,389],[992,651,480]]) pine(ctx,x,y,h,'#485c79')
    ellipse(ctx,'#cad5e4',502,735,498,132)
    ellipse(ctx,'#dbe3ee',510,737,327,84)
    snow(ctx,72,.62)
  },
  studio(ctx) {
    fill(ctx,gradient(ctx,'#e1e9e8','#f8f3ea',0,750),0,0,1000,750)
    const glow = ctx.createRadialGradient(465,245,35,465,245,575)
    glow.addColorStop(0,'#fffdf9')
    glow.addColorStop(1,'#f6f1e900')
    fill(ctx,glow,0,0,1000,750)
    ellipse(ctx,'#fcf8f0',505,785,660,204)
  },
}

export function drawBackdrop(ctx, id, width, height) {
  ctx.save()
  ctx.scale(width / 1000, height / 750)
  const paint = scenes[id] ?? scenes.studio
  paint(ctx)
  ctx.restore()
}
