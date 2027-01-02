import * as THREE from 'three';
import type { MatLib } from '../scene/materials';

export type ItemKind = 'tool' | 'offering' | 'clue';

export interface ItemDef {
  id: string;
  name: string;
  kind: ItemKind;
  desc: string;
  usable: boolean;
  build: (m: MatLib) => THREE.Object3D;
}

function flatBox(mat: THREE.Material, w: number, h: number, d: number): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

export const ITEM_DEFS: ItemDef[] = [
  {
    id: 'diary', name: '丫鬟日记', kind: 'clue', usable: false,
    desc: '一页残破的丫鬟日记，字迹潦草。',
    build: (m) => {
      const g = new THREE.Group();
      g.add(flatBox(m.paperWhite, 0.16, 0.035, 0.22));
      const mark = flatBox(m.redCloth, 0.02, 0.04, 0.06);
      mark.position.set(0.06, 0.005, 0.08);
      g.add(mark);
      return g;
    },
  },
  {
    id: 'ledger', name: '纸扎铺账单', kind: 'clue', usable: false,
    desc: '纸扎铺的账单，页脚有一行小字。',
    build: (m) => {
      const g = new THREE.Group();
      g.add(flatBox(m.paperYellow, 0.18, 0.03, 0.24));
      const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.24, 8), m.woodDark);
      spine.rotation.x = Math.PI / 2;
      spine.position.set(-0.09, 0.005, 0);
      g.add(spine);
      return g;
    },
  },
  {
    id: 'hun_shu', name: '婚书', kind: 'clue', usable: false,
    desc: '吴家的婚书，墨迹犹新。',
    build: (m) => {
      const g = new THREE.Group();
      g.add(flatBox(m.redCloth, 0.2, 0.02, 0.15));
      const seal = flatBox(m.tablet, 0.04, 0.024, 0.04);
      seal.position.set(0.06, 0.004, 0.03);
      g.add(seal);
      return g;
    },
  },
  {
    id: 'joy_cake', name: '喜饼', kind: 'offering', usable: false,
    desc: '喜堂用的喜饼，点着红点。',
    build: (m) => {
      const g = new THREE.Group();
      const cake = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.095, 0.05, 14), m.cake);
      cake.position.y = 0.025;
      g.add(cake);
      const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.012, 10), m.redCloth);
      dot.position.y = 0.055;
      g.add(dot);
      return g;
    },
  },
  {
    id: 'paper_money', name: '纸钱', kind: 'offering', usable: false,
    desc: '一堆给阴间用的纸钱。',
    build: (m) => {
      const g = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const sheet = flatBox(m.paperYellow, 0.16, 0.012, 0.11);
        sheet.position.y = 0.008 + i * 0.013;
        sheet.rotation.y = (i - 1) * 0.18;
        g.add(sheet);
      }
      return g;
    },
  },
  {
    id: 'paper_key', name: '纸扎钥匙', kind: 'tool', usable: false,
    desc: '藏在纸扎中的小铜钥匙。',
    build: (m) => {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 8, 16), m.bronze);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0.01, -0.045);
      g.add(ring);
      const shaft = flatBox(m.bronze, 0.016, 0.016, 0.09);
      shaft.position.set(0, 0.01, 0.02);
      g.add(shaft);
      const tooth = flatBox(m.bronze, 0.04, 0.016, 0.016);
      tooth.position.set(0.02, 0.01, 0.055);
      g.add(tooth);
      return g;
    },
  },
  {
    id: 'copper_bell', name: '铜铃', kind: 'tool', usable: true,
    desc: '纸扎铺的铜铃。掷向远处，能把那东西引开。',
    build: (m) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 10), m.bronze);
      body.scale.y = 1.15;
      body.position.y = 0.055;
      g.add(body);
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.03, 8), m.bronze);
      knob.position.y = 0.115;
      g.add(knob);
      return g;
    },
  },
  {
    id: 'soul_banner', name: '引魂幡', kind: 'tool', usable: true,
    desc: '白幡一面。插在指定处，可引那东西顾盼片刻。',
    build: (m) => {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.5, 6), m.woodDark);
      pole.position.y = 0.75;
      g.add(pole);
      const banner = flatBox(m.paperWhite, 0.3, 0.55, 0.008);
      banner.position.set(0.16, 1.15, 0);
      g.add(banner);
      const tip = flatBox(m.redCloth, 0.3, 0.08, 0.01);
      tip.position.set(0.16, 0.85, 0);
      g.add(tip);
      return g;
    },
  },
  {
    id: 'red_veil', name: '红盖头', kind: 'tool', usable: true,
    desc: '新娘的红盖头。披上可短时不被视作眼中人，但步履迟缓，无法奔跑。',
    build: (m) => {
      const g = new THREE.Group();
      const top = flatBox(m.redCloth, 0.26, 0.045, 0.26);
      top.position.y = 0.025;
      g.add(top);
      const drape = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.2), m.redCloth);
      drape.position.set(0, 0.02, 0.14);
      drape.rotation.x = -0.5;
      g.add(drape);
      return g;
    },
  },
  {
    id: 'cinnabar_talisman', name: '朱砂符', kind: 'tool', usable: true,
    desc: '朱砂画就的符。封住一道门洞，那东西一时无法通过。',
    build: (m) => {
      const g = new THREE.Group();
      const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.28), m.talisman);
      paper.rotation.x = -Math.PI / 2;
      paper.position.y = 0.006;
      g.add(paper);
      return g;
    },
  },
  {
    id: 'ink_line', name: '墨斗线', kind: 'tool', usable: true,
    desc: '纸扎匠的墨斗线。横于门洞，可短暂困住经过者。',
    build: (m) => {
      const g = new THREE.Group();
      const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 10), m.woodDark);
      spool.rotation.z = Math.PI / 2;
      spool.position.set(-0.12, 0.045, 0);
      g.add(spool);
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.3, 6), m.blackLine);
      line.rotation.z = Math.PI / 2;
      line.position.set(0.06, 0.008, 0);
      g.add(line);
      return g;
    },
  },
  {
    id: 'candle', name: '油烛', kind: 'tool', usable: true,
    desc: '一支可照明的油烛。拾于厢房·甲，按对应数字键点亮或熄灭。',
    build: (m) => {
      const g = new THREE.Group();
      const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 0.025, 10), m.bronze);
      dish.position.y = 0.012;
      g.add(dish);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.16, 10), m.redWax);
      body.position.y = 0.1;
      g.add(body);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.06, 8), m.flame);
      flame.position.y = 0.21;
      g.add(flame);
      return g;
    },
  },
  {
    id: 'realgar', name: '雄黄粉', kind: 'tool', usable: false,
    desc: '雄黄粉。撒于祠堂门槛，方可触碰柜中阴婚契。',
    build: (m) => {
      const g = new THREE.Group();
      const pouch = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 10), m.paperYellow);
      pouch.position.y = 0.05;
      g.add(pouch);
      const powder = new THREE.Mesh(new THREE.CircleGeometry(0.05, 10), m.cake);
      powder.rotation.x = -Math.PI / 2;
      powder.position.set(0.09, 0.01, 0.04);
      g.add(powder);
      return g;
    },
  },
  {
    id: 'frag_1', name: '日记残页·一', kind: 'clue', usable: false,
    desc: '残页一：纸扎铺的订货单背面。',
    build: (m) => flatBox(m.paperYellow, 0.14, 0.03, 0.2),
  },
  {
    id: 'frag_2', name: '日记残页·二', kind: 'clue', usable: false,
    desc: '残页二：寿衣衬里夹着的半页。',
    build: (m) => flatBox(m.paperWhite, 0.14, 0.03, 0.2),
  },
  {
    id: 'frag_3', name: '日记残页·三', kind: 'clue', usable: false,
    desc: '残页三：井沿压着的一角。',
    build: (m) => flatBox(m.paperYellow, 0.14, 0.03, 0.2),
  },
  {
    id: 'frag_4', name: '日记残页·四', kind: 'clue', usable: false,
    desc: '残页四：偏房梁上垂落的半张。',
    build: (m) => flatBox(m.paperWhite, 0.14, 0.03, 0.2),
  },
  {
    id: 'yin_contract', name: '阴婚契', kind: 'tool', usable: false,
    desc: '阴婚契。须于灵堂火盆焚化，大门封印方解。',
    build: (m) => {
      const g = new THREE.Group();
      const paper = flatBox(m.redCloth, 0.24, 0.015, 0.16);
      paper.position.y = 0.012;
      g.add(paper);
      const rollL = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.17, 8), m.woodDark);
      rollL.rotation.x = Math.PI / 2;
      rollL.position.set(-0.12, 0.018, 0);
      g.add(rollL);
      const rollR = rollL.clone();
      rollR.position.x = 0.12;
      g.add(rollR);
      return g;
    },
  },
];

export const HOTBAR_ITEM_IDS: string[] = [
  'candle',
  'copper_bell',
  'soul_banner',
  'red_veil',
  'cinnabar_talisman',
  'ink_line',
];

export const CLUE_TEXTS: Record<string, string> = {
  diary: '丫鬟日记，末页：“少爷的冥婚是媒妁之言。喜饼与纸钱须摆上喜堂供桌，方得祖先指路。那东西锁在祠堂东壁的木柜里，钥匙……藏在纸扎铺的纸扎堆中。婚期写在八月十二。读法：账册之月、族谱之世、婚期之月与日。”',
  ledger: '纸扎铺账单，页脚小字：“三月初三，送带铜锁木柜一口，入吴宅祠堂。钥匙未随货——少爷自收。喜堂北侧偏门上了四位数锁。”',
  hun_shu: '婚书：“吴门少爷，冥婚亡故郑小姐，定于八月十二礼成。阴婚契未焚化，阖家不得解大门之封。”',
  genealogy: '吴氏族谱·卷一：“八世祖吴弈，冥婚郑氏小姐，礼成之期定于八月十二，入祠堂受祭。”',
};

export const CLUE_ENDING =
  '残页齐备的终章：“少爷非疯——媒妁以活人配冥婚，少爷抗婚被囚于喜堂。郑氏小姐魂魄不肯入祠，宅中红衣即其残魂。焚契不是祭，是放她走。放她走的人，才能活着出去。”';