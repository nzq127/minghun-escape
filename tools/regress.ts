import * as THREE from 'three';
import { buildMansion } from '../src/scene/mansion';
import { Puzzles } from '../src/systems/puzzles';
import { Inventory } from '../src/systems/inventory';
import { DaySystem } from '../src/systems/days';
import { CLUE_TEXTS, CLUE_ENDING, ITEM_DEFS, HOTBAR_ITEM_IDS } from '../src/entities/items';
import {
  ITEM_PLACEMENTS, NICHE_PLACEMENTS, SPAWN,
  ROOMS, STAIR_LINKS, LIGHT_ANCHORS, HIDE_SPOTS, INTERACT_POINTS, DOOR_ANCHORS, FLOOR_Y,
} from '../src/scene/layout';
import { NavGraph, PATROL_ROUTES } from '../src/ai/waypoints';
import { Perception } from '../src/ai/perception';
import { Bride } from '../src/entities/bride';
import { HandCandle } from '../src/entities/handcandle';
import { HidingMask } from '../src/entities/hidingmask';
import { Barring } from '../src/systems/barring';
import { config } from '../src/config';
import { collideCircle } from '../src/scene/collision';

let failures = 0;
function check(label: string, cond: boolean, detail: string): void {
  if (cond) {
    console.log(`✓ ${label}：${detail}`);
  } else {
    failures++;
    console.log(`✗ ${label}：${detail}`);
    throw new Error(`回归失败于 ${label}`);
  }
}

function installCanvasStub(): void {
  const ctxStub: any = new Proxy({} as any, {
    get(_t, prop: string) {
      if (prop === 'getImageData') {
        return (_x: number, _y: number, w: number, h: number) => ({
          data: new Uint8ClampedArray(w * h * 4), width: w, height: h,
        });
      }
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
        return () => ({ addColorStop: () => undefined });
      }
      if (prop === 'measureText') return () => ({ width: 0 });
      return () => undefined;
    },
    set() { return true; },
  });
  (globalThis as any).document = {
    createElement: (tag: string) =>
      tag === 'canvas' ? { width: 0, height: 0, getContext: () => ctxStub } : {},
  };
}

installCanvasStub();
const scene = new THREE.Scene();
const build = buildMansion(scene);
const ctx = build.ctx;
const boxes = build.boxes;

let cabinetOpened = false;
const puzzles = new Puzzles(ctx, build.refs.gate, build.refs.cabinetDoor);
puzzles.onCabinetOpen = () => { cabinetOpened = true; };
const inv = new Inventory();
const has = (id: string) => inv.has(id);

console.log('【回归 1：厢房·甲出生 + 丫鬟日记 + 初始目标】');
const diarySpot = ITEM_PLACEMENTS.find((p) => p.itemId === 'diary');
check('日记刷点', !!diarySpot && diarySpot.roomId === 'side_a', `diary 位于 ${diarySpot?.roomId}（${diarySpot?.x},${diarySpot?.z}），出生点 ${SPAWN.roomId}`);
check('日记文案', CLUE_TEXTS.diary.length > 0, `CLUE_TEXTS.diary 长度 ${CLUE_TEXTS.diary.length}`);
check('初始目标', puzzles.goal === '探索深宅，寻找破局之法', `goal="${puzzles.goal}"`);

console.log('【回归 2：供桌仪式 → 铜锁浮现】');
check('无供品时供桌拒绝', puzzles.interact('table', has) === '供桌空荡。丫鬟日记说：喜饼与纸钱，缺一不可。', '空手交互返回提示文案');
inv.add('joy_cake', '喜饼', false);
inv.add('paper_money', '纸钱', false);
const childrenBefore = scene.children.length;
const tableMsg = puzzles.interact('table', has);
check('仪式触发', puzzles.state.ritualDone && puzzles.state.lockRevealed, `ritualDone=${puzzles.state.ritualDone}, lockRevealed=${puzzles.state.lockRevealed}`);
check('铜锁浮现文案', tableMsg.includes('铜锁'), `"${tableMsg}"`);
check('铜锁网格入场景', scene.children.length === childrenBefore + 1, `场景对象 ${childrenBefore} → ${scene.children.length}`);
check('目标更新', puzzles.goal === '寻找钥匙，开启祠堂东壁的木柜', `goal="${puzzles.goal}"（lockRevealed 分支）`);

console.log('【回归 3：纸扎钥匙 → 祠堂木柜 → 阴婚契/婚书】');
check('无钥匙时柜拒绝', puzzles.interact('cabinet', has) === '铜锁锁得紧。需要一把钥匙。', '空手交互返回提示文案');
inv.add('paper_key', '纸扎钥匙', false);
const cabinetMsg = puzzles.interact('cabinet', has);
check('开锁成功', puzzles.state.cabinetOpen, `cabinetOpen=${puzzles.state.cabinetOpen}`);
check('开锁文案', cabinetMsg.includes('阴婚契') && cabinetMsg.includes('婚书'), `"${cabinetMsg}"`);
check('柜门隐藏', build.refs.cabinetDoor.mesh.visible === false, `cabinetDoor.mesh.visible=${build.refs.cabinetDoor.mesh.visible}`);
check('柜门碰撞体移除', !boxes.includes(build.refs.cabinetDoor.collider), 'collider 已从 boxes 移除');
check('onCabinetOpen 回调（暗格道具生成钩子）', cabinetOpened, `cabinetOpened=${cabinetOpened}`);
const nicheIds = NICHE_PLACEMENTS.map((p) => p.itemId).sort().join(',');
check('暗格道具存在', nicheIds === 'hun_shu,yin_contract', `NICHE_PLACEMENTS=[${nicheIds}]，房间 ${NICHE_PLACEMENTS.every((p) => p.roomId === 'ci_tang') ? 'ci_tang' : '?'}`);
check('目标更新（柜开未撒雄黄）', puzzles.goal === '取雄黄粉撒于祠堂门槛，方可取柜中阴婚契', `goal="${puzzles.goal}"`);
inv.add('realgar', '雄黄粉', false);
const sprinkleMsg = puzzles.sprinkleRealgar(has);
check('撒雄黄门槛', puzzles.state.thresholdPurified && sprinkleMsg.includes('可取了'), `"${sprinkleMsg}"`);
check('目标更新（门槛净）', puzzles.goal === '把阴婚契投入灵堂火盆焚化', `goal="${puzzles.goal}"`);
check('重复撒拒绝', puzzles.sprinkleRealgar(has) === '门槛已撒过雄黄。', '已撒过返回固定文案');

console.log('【回归 4：焚契前大门封死 → 焚契后解封可通行】');
const gateBlockedBefore = collideCircle(0, 22.0, config.player.radius, boxes);
check('焚契前大门碰撞封死', gateBlockedBefore, `collideCircle(0,22.0)=${gateBlockedBefore}（大门碰撞体 z[21.88,22.12]）`);
inv.add('hun_shu', '婚书', false);
check('持婚书仍拒绝', puzzles.interact('gate', has) === '大门封着朱砂符与麻绳。婚书写明：阴婚契未焚，不得解封。', '交互返回封印文案');
inv.add('yin_contract', '阴婚契', false);
const basinMsg = puzzles.interact('basin', has);
check('焚契成功', puzzles.state.contractBurned, `contractBurned=${puzzles.state.contractBurned}`);
check('焚契文案', basinMsg.includes('封印松了'), `"${basinMsg}"`);
check('大门碰撞体移除', !boxes.includes(build.refs.gate.collider), 'gate.collider 已从 boxes 移除');
check('符纸隐藏', build.refs.gate.talismans.every((t) => !t.visible), `talismans visible=${build.refs.gate.talismans.map((t) => t.visible).join(',')}`);
check('门板旋转开启', Math.abs(build.refs.gate.panelL.rotation.y + 1.9) < 1e-9 && Math.abs(build.refs.gate.panelR.rotation.y - 1.9) < 1e-9, `panelL=${build.refs.gate.panelL.rotation.y}, panelR=${build.refs.gate.panelR.rotation.y}`);
check('焚契后大门可通行', !collideCircle(0, 22.0, config.player.radius, boxes), `collideCircle(0,22.0)=${collideCircle(0, 22.0, config.player.radius, boxes)}`);
check('胜利线 winZ', config.items.winZ === 22.6 && 22.6 > 22, `winZ=${config.items.winZ}（门在 z=22，出门即越过胜利线）`);
check('大门交互放行', puzzles.interact('gate', has) === '大门已开。走。', '交互返回放行文案');
check('最终目标', puzzles.goal === '阴婚契已焚。直奔大门，逃出深宅', `goal="${puzzles.goal}"`);

console.log('【回归 5：铜铃 / 引魂幡 / 红盖头 / 朱砂符 / 墨斗线】');
check('铜铃', puzzles.useItem('copper_bell', 0, 0, 0) === '你把铜铃掷向远处。铃声在别处响起。', '返回掷铃文案');
const bannerMsg = puzzles.useItem('soul_banner', -12, -12, 0);
check('引魂幡插幡', puzzles.bannerPoint !== null && puzzles.bannerPoint.x === -12 && puzzles.bannerPoint.until === config.items.bannerDuration, `bannerPoint=${JSON.stringify(puzzles.bannerPoint)}，bannerDuration=${config.items.bannerDuration}`);
check('引魂幡文案', bannerMsg.includes('引魂幡'), `"${bannerMsg}"`);
check('红盖头计时', puzzles.useItem('red_veil', 0, 0, 5) !== null && puzzles.veilUntil === 5 + config.items.veilDuration, `veilUntil=${puzzles.veilUntil}（now=5 + veilDuration=${config.items.veilDuration}）`);
check('盖头禁跑参数', config.items.veilSpeedFactor === 0.55, `veilSpeedFactor=${config.items.veilSpeedFactor}（game.ts 以 noRun:true 消费）`);
check('远处无门可封', puzzles.useItem('cinnabar_talisman', 12, -2, 0) === '此处没有可封的门洞。', '远离门洞返回拒绝文案');
const talMsg = puzzles.useItem('cinnabar_talisman', 0, -4.4, 0);
check('朱砂符封门', puzzles.doorBarriers.length === 1 && puzzles.blockedDoorIds().has('d_tian_n'), `barriers=${puzzles.doorBarriers.length}, blocked=[${[...puzzles.blockedDoorIds()].join(',')}]，"${talMsg}"`);
const inkMsg = puzzles.useItem('ink_line', 0, -4.4, 0);
check('墨斗线困门', puzzles.trapDoorList(1).some((t) => t.id === 'd_tian_n'), `trapDoorList(1)=${JSON.stringify(puzzles.trapDoorList(1).map((t) => t.id))}，"${inkMsg}"`);
const afterInkExpiry = puzzles.trapDoorList(config.items.inklineDuration + 1);
check('墨斗线到期失效', afterInkExpiry.length === 0, `update 前 trapDoorList(inklineDuration+1)=${JSON.stringify(afterInkExpiry.map((t) => t.id))}（now=9 > until=8）`);
puzzles.update(config.items.talismanDuration + 1);
check('屏障到期自动移除', puzzles.doorBarriers.length === 0, `update(talismanDuration+1=16) 后 barriers=${puzzles.doorBarriers.length}（符 15s / 墨线 8s 均到期）`);

console.log('【回归 6：7 天制推进、睡觉规则与第一天环境】');
const days = new DaySystem(config.days.total);
const seq: boolean[] = [];
for (let i = 0; i < 7; i++) seq.push(days.nextDay());
check('天数递进', days.day === 8 && seq.every((v, i) => v === (i < 6)), `day=${days.day}，nextDay 序列=[${seq.join(',')}]（第 7 天被抓后返回 false → 失败）`);
check('总天数配置', config.days.total === 7, `days.total=${config.days.total}`);
check('睡觉截止', config.days.lastSleepableDay === 6, `lastSleepableDay=${config.days.lastSleepableDay}（第 7 天不可睡）`);
check('新娘首日不激活', config.bride.activeFromDay === 2, `activeFromDay=${config.bride.activeFromDay}（第 1 天无新娘）`);
check('第一天全亮去雾', config.dayOne.fogDensity === 0 && config.dayOne.lightBoost > 1 && config.dayOne.ambientBoost > 1 && config.dayOne.candleBoost > 1, `fogDensity=${config.dayOne.fogDensity}, lightBoost=${config.dayOne.lightBoost}, ambientBoost=${config.dayOne.ambientBoost}, candleBoost=${config.dayOne.candleBoost}`);

console.log('【回归 7：三线索碎片互相印证】');
const diary = CLUE_TEXTS.diary;
const ledger = CLUE_TEXTS.ledger;
const hunShu = CLUE_TEXTS.hun_shu;
check('日记→供桌/木柜/钥匙/纸扎铺', ['喜饼', '纸钱', '供桌', '木柜', '钥匙', '纸扎铺'].every((k) => diary.includes(k)), ` diary 关键词全命中：${diary}`);
check('账单→铜锁木柜来历', ledger.includes('铜锁') && ledger.includes('木柜') && ledger.includes('钥匙未随货'), ` ${ledger}`);
check('婚书→焚契解封', hunShu.includes('阴婚契未焚') && hunShu.includes('解大门之封'), ` ${hunShu}`);
check('线索齐备（含族谱）', Object.keys(CLUE_TEXTS).sort().join(',') === 'diary,genealogy,hun_shu,ledger', `CLUE_TEXTS keys=[${Object.keys(CLUE_TEXTS).sort().join(',')}]`);

console.log('【回归 9：密码偏门 + 雄黄 + 残页终章】');
check('密码配置', config.puzzle.code === '3812', `puzzle.code=${config.puzzle.code}`);
check('三碎片拼码来源', CLUE_TEXTS.ledger.includes('三月初三') && CLUE_TEXTS.genealogy.includes('八世') && CLUE_TEXTS.diary.includes('八月十二') && CLUE_TEXTS.diary.includes('账册之月'), '账册月=3 / 族谱世=8 / 婚期=12');
check('偏门锚点与房间', !!ROOMS.find((r) => r.id === 'store_room') && !!DOOR_ANCHORS.find((a) => a.id === 'd_store_n' && a.width === 1.6), 'store_room + d_store_n(1.6)');
check('偏房在喜堂北侧', !!ROOMS.find((r) => r.id === 'xi_tang').sides.north.includes('d_store_n'), '喜堂 north 含 d_store_n');
const ids = ITEM_DEFS.map((d) => d.id);
check('雄黄粉与四残页定义', ids.includes('realgar') && ['frag_1', 'frag_2', 'frag_3', 'frag_4'].every((f) => ids.includes(f)), 'ITEM_DEFS 含 realgar + frag_1..4');
const fragSpots = ITEM_PLACEMENTS.filter((p) => p.itemId.startsWith('frag_'));
check('残页刷点四处分散', fragSpots.length === 4 && new Set(fragSpots.map((p) => p.roomId)).size === 4, `frag rooms=${fragSpots.map((p) => p.roomId).join(',')}`);
check('终章文案', CLUE_ENDING.length > 0 && CLUE_ENDING.includes('焚契不是祭'), 'CLUE_ENDING 存在');

console.log('【回归 8：多层结构（地窖/阁楼/楼梯/井）】');
const cellar = ROOMS.find((r) => r.id === 'cellar');
const attic = ROOMS.find((r) => r.id === 'attic');
check('地窖/阁楼房间存在', !!cellar && !!attic && cellar.level === 'cellar' && attic.level === 'attic', `cellar=${cellar?.name} attic=${attic?.name}`);
check('楼梯链接', STAIR_LINKS.length === 2 && STAIR_LINKS.every((l) => l.ground.x === l.other.x && l.ground.z === l.other.z), `STAIR_LINKS=${STAIR_LINKS.map((l) => l.id).join(',')}`);
const nav = new NavGraph();
const pathCellar = nav.path('room:ling_tang', 'room:cellar', new Set());
const pathAttic = nav.path('room:side_a', 'room:attic', new Set());
check('新娘可寻路至地窖/阁楼', pathCellar.length > 0 && pathAttic.length > 0, `path ling_tang→cellar=${pathCellar.length} 节点，side_a→attic=${pathAttic.length} 节点`);
check('巡逻路线含地窖/阁楼', PATROL_ROUTES.some((r) => r.includes('cellar')) && PATROL_ROUTES.some((r) => r.includes('attic')), `routes 含 cellar/attic`);
const envLights = LIGHT_ANCHORS.filter((a) => !a.noLight).length;
check('点光源预算', envLights + 1 <= config.lights.maxPointLights, `环境点光源 ${envLights} + 蜡烛 1 = ${envLights + 1} ≤ ${config.lights.maxPointLights}`);
check('地窖躲藏点', HIDE_SPOTS.some((s) => s.id === 'coffin_c' && s.level === 'cellar') && HIDE_SPOTS.some((s) => s.id === 'jar_c' && s.level === 'cellar'), 'coffin_c/jar_c 位于 cellar');
check('井交互点', INTERACT_POINTS.some((p) => p.id === 'p_well'), 'p_well 存在');

console.log('【回归 10：新娘七天形态与守门】');
const forms = config.bride.dayForms;
check('七天形态表', forms.length === 7 && forms[0].active === false, `forms=${forms.length}，day1 active=${forms[0].active}`);
check('第2天仅巡逻不追击', forms[1].visionMul === 0 && forms[1].canChase === false, `visionMul=${forms[1].visionMul}, canChase=${forms[1].canChase}`);
check('第4天提灯形态', forms[3].lantern === true && forms[3].footstepVolume > 1 && forms[3].speedMul < 1, `lantern=${forms[3].lantern}, footstepVolume=${forms[3].footstepVolume}, speedMul=${forms[3].speedMul}`);
check('第7天蒙眼形态', forms[6].blindfold === true && forms[6].visionMul < 0.2 && forms[6].hearingMul === Math.max(...forms.map((f) => f.hearingMul)) && forms[6].speedMul === Math.max(...forms.map((f) => f.speedMul)), `visionMul=${forms[6].visionMul}, hearingMul=${forms[6].hearingMul}, speedMul=${forms[6].speedMul}`);
check('守门窗口', config.bride.guardWindowSec === 60, `guardWindowSec=${config.bride.guardWindowSec}`);
const bride = new Bride(build.ctx.m);
bride.setForm(forms[3]);
check('提灯形态网格切换', bride.lanternMesh.visible === true && bride.blindfoldMesh.visible === false, `lantern=${bride.lanternMesh.visible}, blindfold=${bride.blindfoldMesh.visible}`);
bride.setForm(forms[6]);
check('蒙眼形态网格切换', bride.lanternMesh.visible === false && bride.blindfoldMesh.visible === true, `lantern=${bride.lanternMesh.visible}, blindfold=${bride.blindfoldMesh.visible}`);
const per = new Perception();
const seeB = new THREE.Vector3(0, 0, 0);
const seeF = new THREE.Vector3(0, 0, 1);
const seeP = new THREE.Vector3(0, 0, 3);
check('第2天视觉关闭', per.canSee(seeB, seeF, seeP, [], 2) === false, `canSee(day2)=${per.canSee(seeB, seeF, seeP, [], 2)}`);
check('第3天视觉开启', per.canSee(seeB, seeF, seeP, [], 3) === true, `canSee(day3)=${per.canSee(seeB, seeF, seeP, [], 3)}`);

console.log('【回归 11：音频空间化与威胁表现】');
check('威胁距离', config.audio.threatRange === 6, `threatRange=${config.audio.threatRange}`);
check('环境音事件区间', config.audio.rustleMin < config.audio.rustleMax && config.audio.crackleMin < config.audio.crackleMax, `rustle=[${config.audio.rustleMin},${config.audio.rustleMax}] crackle=[${config.audio.crackleMin},${config.audio.crackleMax}]`);
const hc = new HandCandle(build.ctx.m);
hc.setThreat(0);
hc.update(0, false, 3);
const calm = hc.light.intensity;
hc.setThreat(1);
hc.update(0, false, 3);
const tense = hc.light.intensity;
check('靠近时烛焰变暗', tense < calm && tense > 0, `calm=${calm.toFixed(2)} tense=${tense.toFixed(2)}（threatDim=${config.audio.threatDim}）`);
check('主音量配置存在', config.audio.masterVolume > 0 && config.audio.masterVolume <= 1, `masterVolume=${config.audio.masterVolume}`);

console.log('【回归 12：难度三档与设置项】');
check('难度档位存在', config.difficulty.tier === 'normal' && Object.keys(config.difficulty.tiers).sort().join(',') === 'easy,hard,normal', `tier=${config.difficulty.tier}`);
const t = config.difficulty.tiers;
check('三档单调', t.easy.hearing < t.normal.hearing && t.normal.hearing < t.hard.hearing && t.easy.speed < t.normal.speed && t.normal.speed < t.hard.speed && t.easy.vision < t.normal.vision && t.normal.vision < t.hard.vision, `hearing/speed/vision 三档单调`);
const farP = new THREE.Vector3(0, 0, 8);
config.difficulty.tier = 'easy';
const easySee = per.canSee(seeB, seeF, farP, [], 3);
config.difficulty.tier = 'hard';
const hardSee = per.canSee(seeB, seeF, farP, [], 3);
config.difficulty.tier = 'normal';
check('难度实跑生效（8m 视距）', easySee === false && hardSee === true, `easy canSee=${easySee}, hard canSee=${hardSee}`);
check('鼠标灵敏度默认', config.player.mouseSensitivity === 0.0022, `mouseSensitivity=${config.player.mouseSensitivity}`);

console.log('【回归 13：动态环境物件】');
check('纸扎人头部引用', build.refs.effigies.length === 4 && build.refs.effigies.every((g) => !!g.userData.head), `effigies=${build.refs.effigies.length}，均带 head 引用`);
check('格扇门引用', build.refs.lattices.length === 2 && build.refs.lattices.every((p) => typeof p.userData.baseRot === 'number' && p.userData.openTarget === 0), `lattices=${build.refs.lattices.length}`);

console.log('【回归 14：闩门阻挡玩家 + 蹲伏穿过】');
const barring = new Barring(build.ctx);
const anchorN = DOOR_ANCHORS.find((a) => a.id === 'd_a_n')!;
const boxesBefore = build.boxes.length;
barring.bar(anchorN);
check('闩门加玩家碰撞体', build.boxes.length === boxesBefore + 1 && build.boxes[build.boxes.length - 1].barred === true, `boxes ${boxesBefore}→${build.boxes.length}，barred=true`);
barring.unbar(anchorN.id);
check('破门/撤销移除碰撞体', build.boxes.length === boxesBefore, `boxes 回到 ${build.boxes.length}`);

console.log('【回归 15：躲藏点替换 + 楼层高度】');
check('屏风躲藏点已移除', !HIDE_SPOTS.some((s) => s.id === 'screen'), 'HIDE_SPOTS 不含 screen（屏风保留为装饰）');
const pileSpot = HIDE_SPOTS.find((s) => s.id === 'paper_pile')!;
const shelfSpot = HIDE_SPOTS.find((s) => s.id === 'tablet_shelf')!;
check('新躲藏点在专属房间', pileSpot?.roomId === 'zha_shop' && shelfSpot?.roomId === 'ling_tang' && pileSpot?.requireCrouch === true && shelfSpot?.requireCrouch === true, `paper_pile@${pileSpot?.roomId}、tablet_shelf@${shelfSpot?.roomId}，均需蹲伏`);
const circleOverlaps = (s: { x: number; z: number; level?: string }): boolean =>
  boxes.some((b) => (b.level ?? 'ground') === (s.level ?? 'ground') &&
    s.x + 0.32 > b.minX && s.x - 0.32 < b.maxX && s.z + 0.32 > b.minZ && s.z - 0.32 < b.maxZ);
check('新躲藏点不与墙/道具碰撞体重叠', !circleOverlaps(pileSpot) && !circleOverlaps(shelfSpot), `paper_pile(${pileSpot.x},${pileSpot.z})、tablet_shelf(${shelfSpot.x},${shelfSpot.z}) 均无重叠`);
check('楼层高度配置', FLOOR_Y.cellar === -3.6 && FLOOR_Y.attic === 3.6 && FLOOR_Y.ground === 0, `ground=0 cellar=${FLOOR_Y.cellar} attic=${FLOOR_Y.attic}（相机按楼层叠加）`);

console.log('【回归 16：躲藏点专属视角遮罩】');
const hmask = new HidingMask(build.ctx.m);
check('遮罩覆盖全部躲藏点', HIDE_SPOTS.every((s) => hmask.has(s.id)) && hmask.activeSpotId === null, `${HIDE_SPOTS.length} 个躲藏点全覆盖，初始均隐藏`);
hmask.show('ward_a');
const hmaskVisible = hmask.group.children.filter((c) => c.visible).length;
check('遮罩显示互斥', hmask.activeSpotId === 'ward_a' && hmaskVisible === 1, `show(ward_a) 后可见分组=${hmaskVisible}`);
hmask.show('paper_pile');
check('遮罩切换', hmask.activeSpotId === 'paper_pile' && hmask.group.children.filter((c) => c.visible).length === 1, '切换后仅 paper_pile 可见');
hmask.hide();
check('遮罩可全部隐藏', hmask.activeSpotId === null && hmask.group.children.every((c) => !c.visible), 'hide() 后全隐藏');
check('遮罩距离配置', config.hiding.maskDistance === 0.35, `maskDistance=${config.hiding.maskDistance}`);
check('躲藏点朝向预置', HIDE_SPOTS.every((s) => typeof s.facing === 'number' && s.facing >= -Math.PI && s.facing <= Math.PI), `${HIDE_SPOTS.length} 个躲藏点 facing 均在 [-π, π]`);

console.log('【回归 17：物品栏 + 油烛物品】');
const candleDef = ITEM_DEFS.find((d) => d.id === 'candle');
check('油烛物品存在且可用', !!candleDef && candleDef.usable === true, `candle usable=${candleDef?.usable}`);
check('物品栏 6 格且顺序正确', HOTBAR_ITEM_IDS.length === 6 && HOTBAR_ITEM_IDS[0] === 'candle' && ['copper_bell', 'soul_banner', 'red_veil', 'cinnabar_talisman', 'ink_line'].every((id) => HOTBAR_ITEM_IDS.includes(id)), `HOTBAR=${HOTBAR_ITEM_IDS.join(',')}`);
check('物品栏每格均有物品定义', HOTBAR_ITEM_IDS.every((id) => ITEM_DEFS.some((d) => d.id === id)), '6 个 id 全部有定义');
const candleSpot = ITEM_PLACEMENTS.find((p) => p.itemId === 'candle');
check('油烛刷点在厢房·甲', !!candleSpot && candleSpot.roomId === 'side_a', `candle@${candleSpot?.roomId}(${candleSpot?.x},${candleSpot?.z})`);
const hc2 = new HandCandle(build.ctx.m);
hc2.setLit(true);
hc2.update(0, false, 3);
const litI = hc2.light.intensity;
hc2.setLit(false);
hc2.update(0, false, 3);
const unlitI = hc2.light.intensity;
check('油烛点亮/熄灭生效', litI > 0 && unlitI === 0, `lit=${litI.toFixed(2)} unlit=${unlitI}`);
hc2.setHeld(false);
check('油烛未持有时隐藏', hc2.group.visible === false, 'setHeld(false) → group 不可见');

console.log('');
console.log(failures === 0 ? '回归总结论：全部通过（逻辑层实跑）' : `回归总结论：${failures} 项失败`);
process.exit(failures === 0 ? 0 : 1);