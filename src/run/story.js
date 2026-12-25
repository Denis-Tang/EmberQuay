// Pure bilingual story data and deterministic slot selectors for Expedition and Infection.
// Keeps zero browser, storage, clock, or internal RNG dependencies so host and server code can share it.

export const STATION_IDS = Object.freeze([
  'arcade',
  'cyber',
  'harbor',
  'ridge',
  'ruins',
  'garden',
  'vespera',
]);

export const PERK_IDS = Object.freeze([
  'weakpoint',
  'shell-return',
  'steady-breath',
  'first-round',
  'pierce',
  'one-line',
  'extended-mag',
  'quick-hands',
  'spray-control',
  'last-rounds',
  'rapid-fire',
  'no-ceasefire',
  'thick-shield',
  'fast-charge',
  'shield-break',
  'first-aid',
  'hold-ground',
  'last-breath',
  'light-step',
  'quick-draw',
  'sidearm-relay',
  'close-quarters',
  'blade-guard',
  'shadow-step',
]);

export const DOWN_BUCKETS = Object.freeze(['early', 'middle', 'late']);

export const INFECTION_SLOTS = Object.freeze([
  'start',
  'firstTurn',
  'lastSurvivor',
  'dawn',
  'overrun',
]);

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

export const STORY = deepFreeze({
  intro: [
    {
      zh: '码头灯熄了七年。海缆从余烬港底下穿出去，串着六座沉睡的站点。这一趟，我得赶在潮落前把六个总闸挨个推上去。',
      en: 'The quay lights have been dark for seven years. Six dead stations hang off the cable under Ember Quay, and I have one tide to throw every breaker.',
    },
    {
      zh: '老闸长沈铁还在站里守着，带着他那套安保人机。每亮起一站，他就往剩下的站点退一步，直到最后一站正面撞上。',
      en: 'Warden Shen still holds the line with his security rigs. Every station I light pushes him back one stop, until there is nowhere left to run.',
    },
    {
      zh: '腰上这枚回锚是他当年留下的规矩：人倒在站里，断气前会被拖回港边。闸会全跳回红灯，但带回来的印记归我。',
      en: 'This tether on my belt was his rule: drop inside a station, and it hauls you back to the quay alive. The breakers reset, yet every mark stays mine.',
    },
  ],

  station: {
    arcade: [
      {
        zh: '霓虹映在积水里，踩湿了鞋正好听声。',
        en: 'Neon sits in the puddles. Wet boots give everyone away.',
      },
      {
        zh: '供电塔还在嗡嗡响，绕变电站抄过去。',
        en: 'The power stack still hums. Flank through the substations.',
      },
      {
        zh: '检修台能看清半条街，抢下来就赚了。',
        en: 'The service deck owns half the street. Take it first.',
      },
      {
        zh: '下城断电多年，就这几盏灯还撑着脸面。',
        en: 'Years offline, and these last signs still refuse to go dark.',
      },
    ],
    cyber: [
      {
        zh: '巨轮转得慢，踩上步桥别把背留给下面。',
        en: 'The giant turbine turns slow. Keep your back off the bridge drop.',
      },
      {
        zh: '水汽混着机油味，桥底藏人最省事。',
        en: 'Spray and machine oil. Under the bridge is where they wait.',
      },
      {
        zh: '湿亮中路一眼望到底，绕东边检修台更稳。',
        en: 'The wet center lane is wide open—take the east service deck instead.',
      },
      {
        zh: '步桥两端都能上，西边低管廊也藏着捷径。',
        en: 'Climb the bridge from either side, or crouch through the west duct.',
      },
    ],
    harbor: [
      {
        zh: '石拱底下海缆还温着，老港的闸就在前头。',
        en: "The cable under the stone arches is still warm. Harbor breaker's ahead.",
      },
      {
        zh: '咸风灌进盐巷，穿拱门前先扫一眼石台。',
        en: 'Salt wind cuts the alleys. Check the stone terraces past the arch.',
      },
      {
        zh: '码头钟早停了，闸合上它才肯接着走。',
        en: 'The quay clock stopped years ago. Throw the breaker to wake it.',
      },
      {
        zh: '熟门熟路的老港，偏偏枪口都对着我。',
        en: 'Home quay, same cobblestones, every barrel pointed my way.',
      },
    ],
    ridge: [
      {
        zh: '缆车早冻住了，红屋那侧能挡一阵风。',
        en: 'Cable cars froze solid. The red lodges break the wind.',
      },
      {
        zh: '东边穹顶立着星环，天线底下好绕后。',
        en: 'Bronze sky rings crown the east dome. Slip under the central dish to flank.',
      },
      {
        zh: '雪地反光刺眼，两座装卸台能压住外道。',
        en: 'Snow glare hides nothing. Both loading decks watch the outer lanes.',
      },
      {
        zh: '全网就靠这口大锅往外发信，得拿下它。',
        en: 'The whole grid talks through that dish. We need it lit.',
      },
    ],
    ruins: [
      {
        zh: '红砂岩晒得烫手，回廊拐角全是死角。',
        en: 'Red sandstone bakes in the sun. Every colonnade turn is blind.',
      },
      {
        zh: '峡谷底下还蓄着热，日晷广场最空旷。',
        en: 'Heat still rises from the gorge. The sundial plaza is wide open.',
      },
      {
        zh: '老石柱挡得住步枪，挡不住两面夹击。',
        en: 'Old pillars stop rifle rounds, not a crossfire.',
      },
      {
        zh: '风从神殿缝里吹过去，像有人吹哨。',
        en: 'Wind slips through the temple cracks like a warning whistle.',
      },
    ],
    garden: [
      {
        zh: '北看水母南望日轮，巨莲底下别久站。',
        en: 'Jellyfish north, sunwheels south. Never linger under the lotus.',
      },
      {
        zh: '花房间风道好绕路，东西观景台视野最开。',
        en: 'Slip between the glasshouses, or climb either viewing terrace for sightlines.',
      },
      {
        zh: '温室没断水，净水泵还在替环网喘气。',
        en: 'Water still flows up here. These pumps keep the grid breathing.',
      },
      {
        zh: '玻璃穹顶透着光，枪声一响静得吓人。',
        en: 'Glass dome lets the sky in, then traps every gunshot.',
      },
    ],
    vespera: [
      {
        zh: '钟楼星盘还在转，桥上桥下都能架枪。',
        en: 'The clock astrolabe still turns. Watch both decks of the viaduct.',
      },
      {
        zh: '干船坞龙门吊太显眼，贴着市集拱廊绕过去。',
        en: 'The gantry towers over the dock—flank through the amber arcade.',
      },
      {
        zh: '五座石桥跨过潮闸，踩稳了别漏掉侧面。',
        en: 'Five stone locks span the canal. Check your flanks on every crossing.',
      },
      {
        zh: '青铜闸门挡着海风，北崖穹顶一眼望到底。',
        en: 'Bronze lock gates hold the tide, with the north dome watching all.',
      },
    ],
  },

  elite: [
    {
      zh: '巡逻队长出列了，它盯上掩体就会换位。',
      en: 'Patrol lead just stepped out. It shifts cover every few seconds.',
    },
    {
      zh: '这台带编号的耐打，别跟它站桩对点。',
      en: "That numbered unit takes a beating. Don't trade standing still.",
    },
    {
      zh: '沈铁把值班长放出来了，卡好换弹间隙。',
      en: 'Shen sent out a shift lead. Time your reloads around it.',
    },
    {
      zh: '脚步沉，血也厚，别指望一梭子放倒。',
      en: "Heavier boots, thicker plates. One mag won't drop it.",
    },
  ],

  boss: [
    [
      {
        zh: '总闸在我身后，有本事踩着我推上去。',
        en: 'The main breaker is behind me. Come take it.',
      },
      {
        zh: '又一个不怕烧港的，先接我几发点射。',
        en: 'Another fool ready to burn the quay. Take these bursts first.',
      },
      {
        zh: '五道闸都让你捅开了，这最后一道不行。',
        en: 'You forced five breakers. The last one stays down.',
      },
      {
        zh: '步子挺稳，可惜旧网经不起你这么折腾。',
        en: "Steady footwork. Shame the old grid can't survive your nerve.",
      },
    ],
    [
      {
        zh: '值班组补位！红外线扫过来就给我趴下。',
        en: 'Watch squad, move in! Hit cover when that beam sweeps.',
      },
      {
        zh: '别光盯着我，侧翼三个口子我已经封了。',
        en: 'Eyes off me—I just put three rifles on your flanks.',
      },
      {
        zh: '红线扫过掩体不留情，缩头再找机会。',
        en: 'That sweep cuts anything in the open. Duck, then answer.',
      },
      {
        zh: '人手齐了，看你护盾扛得住几轮合围。',
        en: "Squad's here. Let's see how long that shield holds.",
      },
    ],
    [
      {
        zh: '剩下的全退下！就咱俩，算清这笔旧账。',
        en: 'Everyone else, clear out! Just you and me now.',
      },
      {
        zh: '枪管烫得发红，这一轮齐射躲过去归你。',
        en: "Barrel's glowing hot. Survive this volley and you get your opening.",
      },
      {
        zh: '够硬气。我换一次位，看你跟不跟得上。',
        en: "Tough enough. Let's see if you track my next move.",
      },
      {
        zh: '护盾见底了我也不会让，压上来试试！',
        en: "Even dry on shields I won't step back. Push me!",
      },
    ],
  ],

  down: {
    early: [
      {
        zh: '回锚把你拽回石阶，海风正凉。站里的拐角刚认熟，喘口气再进一趟。',
        en: 'The tether hauled you back to the quay steps. You just learned those corners—catch your breath and go back in.',
      },
      {
        zh: '刚热完枪就被拉回来了。掩体和来路已经摸清，下把不会再吃这闷亏。',
        en: "Pulled back before the barrel even warmed. You know the cover and angles now—you won't eat that ambush twice.",
      },
      {
        zh: '沈铁连面都没露，巡逻兵就先把你送回了港。这口气咽不下，回头讨回来。',
        en: "Shen didn't even show—his patrol sent you home. Hard to swallow; go right back and settle it.",
      },
      {
        zh: '护盾碎得太急，人倒是完好回来了。喘两口气，这一趟就当踩点。',
        en: 'Shield went fast, yet you made it back whole. Catch your breath and call that run a recon.',
      },
    ],
    middle: [
      {
        zh: '过半程才触发回锚，枪感刚起来。趁手还没凉，立刻再推一趟。',
        en: 'Tether tripped past halfway just as your aim locked in. Go again before your hands go cold.',
      },
      {
        zh: '精英和狙击线都见识过了，套路就那么两招。再进一次，该换你掐着表清场。',
        en: "You've seen the elite and the sniper beams now—same tricks every time. Next run, you set the pace.",
      },
      {
        zh: '闸门跳回红灯，刚才那道火网也摸出了缝。顺着这股劲，再冲一趟就能穿过去。',
        en: 'Breakers flipped red again, yet you found the seam in their crossfire. Ride that read and break through next run.',
      },
      {
        zh: '卡在半路被拽回来最不甘心。包抄的路数你已经看透，下一把直接反手压回去。',
        en: "Getting hauled back halfway stings. You've read their flanks now—push right back and take the room.",
      },
    ],
    late: [
      {
        zh: '就差那最后一闸！沈铁把你的回锚按亮时手都在抖，趁热再冲一趟就能掀翻他。',
        en: "One breaker away! Shen's hand shook when he tripped your tether—go right back in and finish him.",
      },
      {
        zh: '都打到最后一站总闸边上了，火候只差一寸。回港稳稳手，下把直接把他按住。',
        en: 'You pushed all the way to the final breaker, an inch short. Steady your hands at the quay and finish him next run.',
      },
      {
        zh: '沈铁的架势已经摸清了，等他一轮齐射打空再压上去。喘口气，下把亮起第六站。',
        en: "You've got Shen's rhythm now—push in once his volley runs dry. Catch your breath at the quay and light station six.",
      },
      {
        zh: '五座站都曾亮在你手里，只剩沈铁硬撑着最后一道门。他快守不住了，再来。',
        en: "Five stations already lit under your boots, and Shen is barely holding the sixth. He's cracking—go again.",
      },
    ],
  },

  clear: {
    first: {
      zh: '第六把总闸落下，整条环网从海底亮到雪岭，余烬港的码头灯一盏接一盏醒了过来。沈铁收了枪靠在墙边，低声说这网没炸算你赌赢，但满负荷可没这么温柔。',
      en: "The sixth breaker drops, and power climbs from seabed to snow peak until every lamp on Ember Quay wakes up. Shen lowers his rifle by the wall—says the grid held this time, though full load won't be this kind.",
    },
    repeat: [
      {
        zh: '六站全亮，海面上的灯带比上回更稳。沈铁把备用钥匙抛在石阶上，说下一轮他要把限流阀拧紧些，看你还能不能把时间压进老纪录里。',
        en: "All six lit, the harbor beacons steadier than last run. Shen tosses a spare key onto the steps—says he's tightening the limiter next round to test your record.",
      },
      {
        zh: '你收枪走出最后一站，潮汐涡轮和雪岭天线同时应了一声。港口的渔船已经敢在夜里靠岸，这趟巡线没白跑。',
        en: 'You sling your rifle leaving the last station as the turbine and peak dish hum in sync. Night boats are docking again—worth every round fired.',
      },
      {
        zh: '沈铁在频道里哼了一声，说你的走位比当年老队里那批人还刁。环网稳稳亮到天明，码头炉火也跟着重新旺起来。',
        en: 'Shen grunts over comms that you move sharper than his old crew. The grid holds steady till dawn, and the quay braziers burn bright again.',
      },
      {
        zh: '六道绿灯连成一圈，这一趟连回锚都没响过。你把枪架回码头墙角，明天的班次还等着有人把这条线走熟。',
        en: "Six green lamps close the loop, and your tether never even chirped. You rack your rifle by the quay wall—tomorrow's shift still needs a steady hand.",
      },
    ],
  },

  unlock: {
    weakpoint: {
      zh: '瞄高半寸，省下的子弹够打下一波。',
      en: 'Aim half an inch higher and save rounds for the next wave.',
    },
    'shell-return': {
      zh: '打得够准，弹匣自己会替你吐回几发。',
      en: 'Hit clean enough and the mag pays the rounds right back.',
    },
    'steady-breath': {
      zh: '屏住气，一枪压着一枪，准星越来越稳。',
      en: 'Hold your breath—each clean shot settles the scope tighter.',
    },
    'first-round': {
      zh: '新压满的弹匣，头一发专用来开门见红。',
      en: 'Fresh mag, first round—built to crack the fight open.',
    },
    pierce: {
      zh: '敌人爱排成一列冲锋，这发弹刚好省事。',
      en: 'They love rushing single file. One shot cuts right into the next behind them.',
    },
    'one-line': {
      zh: '前一个刚倒，枪栓还没落稳，下一个已经进镜。',
      en: 'Before the first one hits the floor, the next is already lined up.',
    },
    'extended-mag': {
      zh: '弹匣加长了一截，少换一次弹就少露一次背。',
      en: 'Longer mag means fewer reloads and fewer blind seconds.',
    },
    'quick-hands': {
      zh: '旧卡扣磨顺了手，眨眼工夫新弹匣已到位。',
      en: 'Worn the latch smooth—new mag clicks home in a blink.',
    },
    'spray-control': {
      zh: '枪口跳完头几发就乖了，越压越往一点聚。',
      en: 'Ride out the first kicks and the stream pulls right to center.',
    },
    'last-rounds': {
      zh: '弹匣见底那五发装得最重，留给硬骨头。',
      en: 'The last five rounds in the clip pack the heaviest punch.',
    },
    'rapid-fire': {
      zh: '枪机提了半档，巷战里先响枪的人说了算。',
      en: 'Cycled up a notch—in tight alleys, the faster rifle wins.',
    },
    'no-ceasefire': {
      zh: '有人倒下就别松扳机，趁这两秒把对面压死。',
      en: 'Drop one and stay on the trigger—two free seconds to pin them.',
    },
    'thick-shield': {
      zh: '电容多焊了一排，挨两发流弹照样往前顶。',
      en: 'Extra cells soldered in—shrug off stray fire and keep pushing.',
    },
    'fast-charge': {
      zh: '往掩体后缩一会儿，护盾比平时更早嗡一声亮回来。',
      en: 'Duck behind cover and your shield kicks back in sooner than usual.',
    },
    'shield-break': {
      zh: '护盾炸开别慌，那股余电正好灌进枪口。',
      en: "Don't flinch when the shield pops—dump that surge downrange.",
    },
    'first-aid': {
      zh: '清完一小撮，腰间旧药盒自己亮绿灯。',
      en: 'Clear five heads and the belt med-pack clicks green.',
    },
    'hold-ground': {
      zh: '蹲稳了把肩抵实，正面泼来的子弹没那么咬肉。',
      en: "Drop low and brace your shoulder—incoming fire won't bite as hard.",
    },
    'last-breath': {
      zh: '眼看要触发回锚，护盾硬生生替你抢回一口气。',
      en: 'Right on the edge of blackout, the shield buys you one more breath.',
    },
    'light-step': {
      zh: '卸掉多余挂件，拐角绕背快了半步。',
      en: 'Stripped the dead weight—half a step faster around every corner.',
    },
    'quick-draw': {
      zh: '枪带调短两指，换手枪比对面拉栓还快。',
      en: 'Shortened the sling—your sidearm beats their bolt cycle.',
    },
    'sidearm-relay': {
      zh: '主枪空仓别急着换弹，拔出手枪接着点名。',
      en: 'Primary clicks dry? Skip the reload and let the sidearm finish.',
    },
    'close-quarters': {
      zh: '贴到五步以内，枪口火光比准星还好使。',
      en: 'Inside five paces, muzzle flash beats any sight.',
    },
    'blade-guard': {
      zh: '短刃收手那一下，顺带把护盾电容蹭亮。',
      en: 'Every clean blade finish sparks the shield right back up.',
    },
    'shadow-step': {
      zh: '一刀放倒人就滑进阴影，旁边的哨兵还没转过头。',
      en: 'Drop one up close and slip into the dark before the rest look.',
    },
  },

  heat: [
    {
      zh: '一级加压：沈铁把外围警戒调快了半拍，先试试你的脚力。',
      en: 'Heat 1: Shen nudged the outer patrol faster. Just a warm-up test.',
    },
    {
      zh: '二级加压：电容限流启动，躲回掩体喘气得比平时多等片刻。',
      en: 'Heat 2: Capacitor throttle is on. Shields take longer to catch up.',
    },
    {
      zh: '三级加压：侧翼多了一把同时开火的枪，中路再站着对射会吃大亏。',
      en: 'Heat 3: One more shooter opens up at once. Standing mid-lane will cost you.',
    },
    {
      zh: '四级加压：各站安保换上了旧库重甲，不打准要害弹匣很快就空。',
      en: 'Heat 4: Heavy plates pulled from the vault. Miss the head and your mags dry fast.',
    },
    {
      zh: '五级加压：进站补给压到最低，每次清场后的喘息都得精打细算。',
      en: 'Heat 5: Station rations cut thin. Every drop of health between stops counts.',
    },
    {
      zh: '六级加压：瞄准线和刀手一起逼上来，站里几乎没留安静的角落。',
      en: 'Heat 6: Beams and blades push together. Hardly a quiet corner left on the map.',
    },
    {
      zh: '七级加压：整条环网红灯狂闪，沈铁把当年事故前那套封锁全搬出来了。',
      en: 'Heat 7: Red lamps across the whole loop. Shen dusted off the pre-blackout lockdown.',
    },
    {
      zh: '八级满载：全网顶格运转。能扛着这一轮把六闸推亮，旧港以后归你守。',
      en: 'Heat 8: Full grid load. Light all six breakers through this, and Ember Quay is yours.',
    },
  ],

  infection: {
    start: [
      {
        zh: '风道渗雾了，趁这十二秒抢个好高点。',
        en: 'Spore mist in the vents—twelve seconds to take high ground.',
      },
      {
        zh: '别挤在一块儿，谁先变脸谁也不知道。',
        en: 'Spread out. Nobody knows who turns first.',
      },
      {
        zh: '弹匣压满，挑条退路，倒数快结束了。',
        en: 'Top off your mag and pick an exit. Countdown is almost up.',
      },
      {
        zh: '听见通风口闷响了，离旁边那位远两步。',
        en: 'Hear that thump in the ducts? Step away from your neighbor.',
      },
    ],
    firstTurn: [
      {
        zh: '有两个人脚步不对了，拉开距离开火！',
        en: 'Two of them just broke stride—make space and shoot!',
      },
      {
        zh: '母体露头了，打头或补刀才算彻底按住。',
        en: 'Hosts are loose! Headshots or blades keep them down.',
      },
      {
        zh: '别让他们贴身，蹭到一下就换边站了。',
        en: 'Keep them off you—one scratch and you switch sides.',
      },
      {
        zh: '哨声响了，刚才的队友现在正朝你扑来。',
        en: "Alarm's up. Your teammate from ten seconds ago is charging.",
      },
    ],
    lastSurvivor: [
      {
        zh: '全场就剩你站着，备弹管够，撑住！',
        en: 'Last one standing. Ammo is endless—hold the line!',
      },
      {
        zh: '别回头数身后几个，枪管烧红也别松手。',
        en: "Don't count how many are behind you. Keep firing.",
      },
      {
        zh: '弹药锁开了，现在整张图都盯着你。',
        en: 'Ammo lock is off, and the whole map is on you now.',
      },
      {
        zh: '就剩最后一口气，把每一发都压在头上。',
        en: 'Down to the wire—put every round into their heads.',
      },
    ],
    dawn: [
      {
        zh: '换风了，天边发白，活下来的人守住了。',
        en: 'Wind shifted and the sky turned pale. Survivors held.',
      },
      {
        zh: '清风吹散菌雾，最后一秒还在站着就算赢。',
        en: 'Fresh wind clears the mist. Still standing at zero—you win.',
      },
      {
        zh: '钟声敲响，防线没破，这回合算幸存者的。',
        en: 'Bell rings, line intact. This round goes to the survivors.',
      },
      {
        zh: '撑到天亮了，把烫手的枪放下来喘口气。',
        en: 'Made it to dawn. Lower that hot barrel and breathe.',
      },
    ],
    overrun: [
      {
        zh: '最后一盏手电熄了，整张图都归雾里的人。',
        en: 'The last flashlight went out. The map belongs to the mist.',
      },
      {
        zh: '枪声全停了，脚步声倒是响成一片。',
        en: 'Gunfire went quiet. Only running boots left.',
      },
      {
        zh: '没人撑到换风，这一回合感染者清场。',
        en: 'Nobody made it to dawn. Infected sweep the round.',
      },
      {
        zh: '防线合拢了，下回合记得挑条更稳的退路。',
        en: 'Line collapsed. Pick a cleaner escape route next round.',
      },
    ],
  },
});

function assertRoll(roll) {
  if (typeof roll !== 'number' || !Number.isFinite(roll) || roll < 0 || roll > 1) {
    throw new RangeError(`Story roll must be a finite number in [0, 1], got ${String(roll)}`);
  }
  return roll;
}

export function pickFrom(list, roll = 0) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const r = assertRoll(roll);
  const index = Math.min(list.length - 1, Math.floor(r * list.length));
  return list[index];
}

export function downBucket(station) {
  if (typeof station !== 'number' || !Number.isFinite(station)) return 'early';
  if (station <= 3) return 'early';
  if (station <= 5) return 'middle';
  return 'late';
}

export function pickStory(slot, roll = 0) {
  assertRoll(roll);
  if (typeof slot !== 'string' || !slot) return null;

  if (slot === 'intro') return [...STORY.intro];
  if (slot === 'elite') return pickFrom(STORY.elite, roll);

  const dot = slot.indexOf('.');
  if (dot <= 0 || dot === slot.length - 1) return null;
  const group = slot.slice(0, dot);
  const key = slot.slice(dot + 1);

  if (group === 'intro') {
    const idx = Number(key) - 1;
    return Number.isInteger(idx) && idx >= 0 && idx < STORY.intro.length ? STORY.intro[idx] : null;
  }
  if (group === 'station') {
    return Object.hasOwn(STORY.station, key) ? pickFrom(STORY.station[key], roll) : null;
  }
  if (group === 'boss') {
    const idx = Number(key) - 1;
    return Number.isInteger(idx) && idx >= 0 && idx < STORY.boss.length ? pickFrom(STORY.boss[idx], roll) : null;
  }
  if (group === 'down') {
    return Object.hasOwn(STORY.down, key) ? pickFrom(STORY.down[key], roll) : null;
  }
  if (group === 'clear') {
    if (key === 'first') return STORY.clear.first;
    if (key === 'repeat') return pickFrom(STORY.clear.repeat, roll);
    return null;
  }
  if (group === 'unlock') {
    return Object.hasOwn(STORY.unlock, key) ? STORY.unlock[key] : null;
  }
  if (group === 'heat') {
    const idx = Number(key) - 1;
    return Number.isInteger(idx) && idx >= 0 && idx < STORY.heat.length ? STORY.heat[idx] : null;
  }
  if (group === 'infection') {
    return Object.hasOwn(STORY.infection, key) ? pickFrom(STORY.infection[key], roll) : null;
  }
  return null;
}

export function formatStory(entry, locale = 'zh') {
  if (!entry) return null;
  const english = typeof locale === 'string' && /^en(?:$|[-_])/i.test(locale.trim());
  const field = english ? 'en' : 'zh';
  if (Array.isArray(entry)) return entry.map(item => item[field]);
  return entry[field];
}
