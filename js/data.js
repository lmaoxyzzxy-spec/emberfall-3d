'use strict';
/* ===== Dữ liệu RPG v2: 6 Vùng cấp độ, 13 loại quái, 8 nguyên liệu rơi, 12 công thức rèn, Cây kỹ năng, 10 nhiệm vụ ===== */
export const RARITY = [
  { n: 'Thường', c: '#c9ccd3', hex: 0xc9ccd3 },
  { n: 'Tốt', c: '#66df74', hex: 0x66df74 },
  { n: 'Hiếm', c: '#4ba7ff', hex: 0x4ba7ff },
  { n: 'Sử Thi', c: '#be70ff', hex: 0xbe70ff },
  { n: 'Huyền Thoại', c: '#ff9d35', hex: 0xff9d35 },
];

export const ZONES = [
  { id: 0, name: 'Đồng Cỏ & Rìa Rừng', lvl: 'Cấp 1–3', music: 'field', fog: 0.0085 },
  { id: 1, name: 'Rừng Sâu & Phế Tích', lvl: 'Cấp 4–7', music: 'ruins', fog: 0.011 },
  { id: 2, name: 'Đầm Lầy Sương Độc', lvl: 'Cấp 8–11', music: 'swamp', fog: 0.02 },
  { id: 3, name: 'Cao Nguyên Tro Tàn', lvl: 'Cấp 12–14', music: 'highlands', fog: 0.013 },
  { id: 4, name: 'Hầm Ngục Tro Tàn', lvl: 'Cấp 15–16', music: 'dungeon', fog: 0.016 },
  { id: 5, name: 'Làng Embervale', lvl: 'Khu an toàn', music: 'village', fog: 0.0072 },
];
export const ZONE_NAMES = ZONES.map((z) => z.name);
export const SLOT_LABELS = { weapon: 'Vũ khí', armor: 'Giáp', charm: 'Bùa chú' };

export const ATTRS = [
  { id: 'str', name: 'Sức mạnh', desc: '+2.4 Công, +2% sát thương kỹ năng vật lý' },
  { id: 'agi', name: 'Nhanh nhẹn', desc: '+0.9% Bạo kích, +0.18 Tốc chạy, +1.3% Tốc đánh' },
  { id: 'int', name: 'Trí tuệ', desc: '+10 Mana, +0.6 Hồi mana/s, +1.8% sát thương phép' },
  { id: 'vit', name: 'Thể lực', desc: '+18 Máu tối đa, +0.8 Thủ, +6 Thể lực' },
];

/* 8 Nguyên liệu quái rơi để rèn vũ khí / giáp / bùa */
export const MATERIALS = {
  slime_gel: { name: 'Nhựa Slime', icon: 'm-gel', color: '#62e876', rar: 0, src: 'Slime Lục / Slime Tro / Slime Độc' },
  wolf_fang: { name: 'Nanh Sói', icon: 'm-fang', color: '#ece6d4', rar: 1, src: 'Sói Xám / Sói Bóng Đêm' },
  shadow_pelt: { name: 'Da Bóng Đêm', icon: 'm-pelt', color: '#9c86d8', rar: 2, src: 'Sói Bóng Đêm (Rừng Sâu)' },
  bat_wing: { name: 'Cánh Dơi', icon: 'm-wing', color: '#c486e8', rar: 1, src: 'Dơi Đầm Lầy / Dơi Huyết' },
  venom_sac: { name: 'Túi Độc', icon: 'm-venom', color: '#46e696', rar: 2, src: 'Slime Độc / Phù Thủy Đầm Lầy' },
  bone_shard: { name: 'Mảnh Xương Cổ', icon: 'm-bone', color: '#e6dfc8', rar: 2, src: 'Xương Cung / Xương Kiếm' },
  stone_core: { name: 'Lõi Đá Cổ', icon: 'm-core', color: '#6ab6ff', rar: 3, src: 'Golem Rêu / Golem Đá Cổ' },
  ember_heart: { name: 'Tim Tro Tàn', icon: 'm-heart', color: '#ff8e38', rar: 4, src: 'Hiệp Sĩ Tro / Lãnh Chúa Tro' },
};

/* Công thức rèn trang bị từ drops của quái */
export const RECIPES = [
  // Bậc 1 (Tốt — Lv 3)
  { id: 'r_gel_charm', name: 'Nhẫn Nhựa Tinh Luyện', slot: 'charm', icon: 'ring', ilvl: 3, rar: 1, gold: 35, mats: { slime_gel: 3 }, fixed: { hp: 28, mp: 18, def: 2 } },
  { id: 'r_wolf_wpn', name: 'Vũ Khí Nanh Sói', slot: 'weapon', classIcon: true, ilvl: 4, rar: 1, gold: 65, mats: { wolf_fang: 3, slime_gel: 2 }, fixed: { atk: 16, crit: 0.04 } },
  { id: 'r_wolf_arm', name: 'Giáp Da Sói', slot: 'armor', icon: 'armor', ilvl: 4, rar: 1, gold: 60, mats: { wolf_fang: 2, slime_gel: 3 }, fixed: { def: 11, hp: 42 } },
  // Bậc 2 (Hiếm — Lv 8)
  { id: 'r_shadow_wpn', name: 'Vũ Khí Phong Ảnh', slot: 'weapon', classIcon: true, ilvl: 8, rar: 2, gold: 130, mats: { shadow_pelt: 2, wolf_fang: 3, bat_wing: 2 }, fixed: { atk: 28, crit: 0.07, aspd: 0.08 } },
  { id: 'r_shadow_arm', name: 'Giáp Bóng Đêm', slot: 'armor', icon: 'armor', ilvl: 8, rar: 2, gold: 120, mats: { shadow_pelt: 3, bat_wing: 2 }, fixed: { def: 19, hp: 78, spd: 0.55 } },
  { id: 'r_bat_charm', name: 'Bùa Mắt Dơi', slot: 'charm', icon: 'amulet', ilvl: 8, rar: 2, gold: 110, mats: { bat_wing: 4, slime_gel: 2 }, fixed: { mp: 42, crit: 0.06, atk: 8 } },
  // Bậc 3 (Sử Thi — Lv 12)
  { id: 'r_venom_wpn', name: 'Vũ Khí Độc Dược', slot: 'weapon', classIcon: true, ilvl: 12, rar: 3, gold: 240, mats: { venom_sac: 3, bone_shard: 3, shadow_pelt: 2 }, fixed: { atk: 44, crit: 0.1, aspd: 0.12, burn: true } },
  { id: 'r_bone_arm', name: 'Giáp Xương Cổ', slot: 'armor', icon: 'armor', ilvl: 12, rar: 3, gold: 230, mats: { bone_shard: 4, stone_core: 1 }, fixed: { def: 32, hp: 135, spd: 0.5 } },
  { id: 'r_core_charm', name: 'Ấn Chú Thạch Cổ', slot: 'charm', icon: 'charm', ilvl: 12, rar: 3, gold: 220, mats: { stone_core: 2, venom_sac: 2 }, fixed: { hp: 85, mp: 60, def: 10, atk: 12 } },
  // Bậc 4 (Huyền Thoại — Lv 16)
  { id: 'r_ember_wpn', name: 'Thần Binh Tro Tàn', slot: 'weapon', classIcon: true, ilvl: 16, rar: 4, gold: 480, mats: { ember_heart: 2, stone_core: 3, bone_shard: 4 }, fixed: { atk: 68, crit: 0.16, aspd: 0.2, burn: true } },
  { id: 'r_ember_arm', name: 'Chiến Giáp Huyền Thoại', slot: 'armor', icon: 'armor', ilvl: 16, rar: 4, gold: 440, mats: { ember_heart: 1, stone_core: 3, shadow_pelt: 4 }, fixed: { def: 48, hp: 230, spd: 0.85 } },
  { id: 'r_ember_charm', name: 'Vương Ấn Embervale', slot: 'charm', icon: 'charm', ilvl: 16, rar: 4, gold: 420, mats: { ember_heart: 1, venom_sac: 3, bone_shard: 3 }, fixed: { atk: 24, def: 16, hp: 120, mp: 90, crit: 0.1 } },
];

export const CLASSES = {
  warrior: {
    name: 'Kiếm Sĩ', icon: 'sword', color: '#e85b55', hex: 0xe85b55,
    desc: 'Cận chiến thép lửa. Combo 3 đòn nặng, giáp dày và kỹ năng chấn động đất trời.',
    hp: 155, mp: 75, atk: 14, def: 5, speed: 9.4, mpRegen: 6.5, range: 'Cận chiến',
    skills: {
      passive: { name: 'Kiếm Pháp Liên Hoàn', icon: 'sword', max: 5, desc: 'Tăng sát thương đánh thường, hút máu nhẹ và bạo kích khi chém.' },
      q: { name: 'Xoáy Kiếm', cd: 7, mp: 22, icon: 'whirl', max: 5, desc: 'Xoay chém lốc thép quanh thân kéo dài, bắn tia lửa.' },
      e: { name: 'Chấn Địa', cd: 10.5, mp: 30, icon: 'slam', max: 5, desc: 'Nhảy parabol đập đất, dựng gai đá 3D gây choáng diện rộng.' },
      r: { name: 'Thiên Hỏa Trảm', cd: 18, mp: 42, icon: 'flame', max: 5, desc: 'Tối thượng: Cột lửa ngút trời, giáp lửa giảm sát thương & sóng dung nham.' },
    },
    weapons: ['Kiếm Sắt', 'Trường Kiếm', 'Đại Kiếm', 'Kiếm Thép', 'Kiếm Rồng', 'Thần Kiếm Tro'], wicon: 'sword',
  },
  archer: {
    name: 'Cung Thủ', icon: 'bow', color: '#58c876', hex: 0x58c876,
    desc: 'Tầm xa cơ động. Tên tuân theo trọng lực & gió, bạo kích liên hoàn cực gắt.',
    hp: 118, mp: 90, atk: 13, def: 2.5, speed: 10.6, mpRegen: 7.5, range: 'Tầm xa',
    skills: {
      passive: { name: 'Ưng Nhãn', icon: 'bow', max: 5, desc: 'Tăng bạo kích, tốc đánh và tốc độ bay của mũi tên.' },
      q: { name: 'Mưa Tên', cd: 6, mp: 20, icon: 'rain', max: 5, desc: 'Bắn loạt tên theo quỹ đạo cầu vồng phủ kín mục tiêu.' },
      e: { name: 'Mũi Tên Xuyên', cd: 9, mp: 26, icon: 'pierce', max: 5, desc: 'Mũi tên siêu thanh xuyên mọi mục tiêu để lại vòng gió.' },
      r: { name: 'Bão Tên Bóng Đêm', cd: 17, mp: 42, icon: 'volley', max: 5, desc: 'Tối thượng: Cổng ma ảnh phóng loạt tên tự dẫn đường.' },
    },
    weapons: ['Cung Gỗ', 'Cung Săn', 'Trường Cung', 'Cung Thép', 'Cung Rồng', 'Thần Cung Tro'], wicon: 'bow',
  },
  mage: {
    name: 'Pháp Sư', icon: 'staff', color: '#7294ff', hex: 0x7294ff,
    desc: 'Khống chế nguyên tố. Dựng tinh thể băng, gọi thiên lôi và thiên thạch dung nham.',
    hp: 100, mp: 150, atk: 16, def: 1.8, speed: 9.6, mpRegen: 10.5, range: 'Phép thuật',
    skills: {
      passive: { name: 'Dòng Chảy Cổ Ngữ', icon: 'staff', max: 5, desc: 'Tăng sát thương phép, hồi mana nhanh và giảm hồi chiêu.' },
      q: { name: 'Băng Giá', cd: 8, mp: 26, icon: 'frost', max: 5, desc: 'Trồi vòng tinh thể băng 3D gây sát thương & đóng băng làm chậm.' },
      e: { name: 'Thiên Lôi', cd: 10.5, mp: 34, icon: 'bolt', max: 5, desc: 'Triệu hồi nhiều tia sét phân nhánh giáng từ tầng mây.' },
      r: { name: 'Thiên Thạch Tro Tàn', cd: 19, mp: 50, icon: 'meteor', max: 5, desc: 'Tối thượng: Kéo thiên thạch dung nham khổng lồ thiêu rụi đấu trường.' },
    },
    weapons: ['Gậy Gỗ', 'Trượng Tro', 'Quyền Trượng', 'Gậy Pha Lê', 'Trượng Rồng', 'Thần Trượng Tro'], wicon: 'staff',
  },
};

/* 13 loại quái chia theo từng cấp độ & vùng, có khối lượng vật lý (mass) & bảng rơi nguyên liệu */
export const ENEMIES = {
  slime_green: { name: 'Slime Lục', tier: 'normal', mass: 26, hp: 26, dmg: 6, speed: 3.3, r: 0.72, aggro: 12, xp: 1.0, gold: [2, 5], lvl: [1, 2], drops: [['slime_gel', 0.65, 1]] },
  slime_ash: { name: 'Slime Tro', tier: 'normal', mass: 32, hp: 36, dmg: 8, speed: 3.6, r: 0.78, aggro: 13, xp: 1.2, gold: [3, 7], lvl: [2, 3], drops: [['slime_gel', 0.75, 1]] },
  wolf: { name: 'Sói Xám', tier: 'normal', mass: 56, hp: 48, dmg: 11, speed: 6.4, r: 0.85, aggro: 16, xp: 1.6, gold: [5, 10], lvl: [4, 5], drops: [['wolf_fang', 0.6, 1]] },
  shadow_wolf: { name: 'Sói Bóng Đêm', tier: 'elite', mass: 78, hp: 78, dmg: 15, speed: 7.4, r: 1.02, aggro: 18, xp: 2.3, gold: [9, 16], lvl: [6, 7], drops: [['wolf_fang', 0.75, 1], ['shadow_pelt', 0.55, 1]] },
  moss_golem: { name: 'Golem Rêu', tier: 'golem', mass: 340, hp: 190, dmg: 22, speed: 2.9, r: 1.38, aggro: 15, xp: 4.4, gold: [22, 38], lvl: [7, 7], drops: [['stone_core', 0.72, 1], ['slime_gel', 0.8, 2]] },
  bat: { name: 'Dơi Đầm Lầy', tier: 'normal', mass: 22, hp: 42, dmg: 12, speed: 7.0, r: 0.68, aggro: 17, xp: 1.7, gold: [6, 12], lvl: [8, 9], drops: [['bat_wing', 0.65, 1]] },
  poison_slime: { name: 'Slime Độc', tier: 'normal', mass: 38, hp: 62, dmg: 15, speed: 3.9, r: 0.84, aggro: 14, xp: 2.0, gold: [8, 15], lvl: [9, 10], drops: [['slime_gel', 0.6, 2], ['venom_sac', 0.55, 1]] },
  blood_bat: { name: 'Dơi Huyết', tier: 'elite', mass: 28, hp: 68, dmg: 17, speed: 7.8, r: 0.76, aggro: 19, xp: 2.4, gold: [10, 18], lvl: [10, 11], drops: [['bat_wing', 0.8, 2], ['venom_sac', 0.4, 1]] },
  swamp_witch: { name: 'Phù Thủy Đầm Lầy', tier: 'elite', mass: 68, hp: 145, dmg: 21, speed: 4.0, r: 0.85, aggro: 21, xp: 3.8, gold: [18, 30], lvl: [11, 11], drops: [['venom_sac', 0.85, 2], ['shadow_pelt', 0.45, 1]] },
  skeleton: { name: 'Xương Cung Thủ', tier: 'normal', mass: 62, hp: 78, dmg: 18, speed: 4.2, r: 0.72, aggro: 21, xp: 2.6, gold: [11, 20], lvl: [12, 13], drops: [['bone_shard', 0.68, 1]] },
  skeleton_knight: { name: 'Xương Kiếm Sĩ', tier: 'normal', mass: 85, hp: 108, dmg: 22, speed: 4.8, r: 0.78, aggro: 18, xp: 2.9, gold: [13, 24], lvl: [12, 14], drops: [['bone_shard', 0.8, 2]] },
  ash_golem: { name: 'Golem Đá Cổ', tier: 'golem', mass: 450, hp: 290, dmg: 32, speed: 2.9, r: 1.48, aggro: 16, xp: 5.8, gold: [28, 48], lvl: [14, 14], drops: [['stone_core', 0.9, 1], ['bone_shard', 0.6, 2]] },
  ash_knight: { name: 'Hiệp Sĩ Tro', tier: 'elite', mass: 120, hp: 260, dmg: 28, speed: 5.1, r: 0.95, aggro: 20, xp: 5.2, gold: [26, 46], lvl: [15, 15], drops: [['ember_heart', 0.55, 1], ['bone_shard', 0.8, 2]] },
  boss: { name: 'Lãnh Chúa Tro', tier: 'boss', mass: 700, hp: 1450, dmg: 28, speed: 4.7, r: 1.75, aggro: 30, xp: 95, gold: [350, 500], lvl: [16, 16], drops: [['ember_heart', 1.0, 2], ['stone_core', 1.0, 2]] },
};

export const ARMOR_NAMES = ['Áo Vải', 'Giáp Da', 'Giáp Xích', 'Giáp Thép', 'Giáp Rồng', 'Chiến Giáp Tro'];
export const CHARM_NAMES = ['Nhẫn', 'Bùa Hộ Mệnh', 'Mặt Dây', 'Ấn Chú'];
export const EPITHETS = ['của Tro Tàn', 'của Sói Đêm', 'của Bão Tố', 'của Bóng Tối', 'của Rồng Lửa', 'của Vì Sao', 'của Lãng Quên'];

/* 10 Nhiệm vụ: 6 Chính tuyến + 3 Phụ + 1 Săn thưởng lặp lại */
export const QUESTS = {
  q_slime: {
    name: 'Nỗi Lo Của Làng', kind: 'main', giver: 'aldric', requires: [],
    offer: ['Chào lữ khách! Lũ Slime ở Đồng Cỏ & Rìa Rừng đang tràn sát Embervale.', 'Hãy diệt 6 con Slime (Lục hoặc Tro) để bảo vệ làng và thu thập Nhựa Slime để sau này rèn đồ!'],
    hint: 'Tiêu diệt Slime Lục / Slime Tro quanh rìa Làng Embervale (Cấp 1–3).',
    done: ['Xuất sắc! Ta tặng ngươi vàng, trang bị và 1 Điểm Kỹ Năng (phím K để nâng chiêu).'],
    obj: [{ type: 'killGroup', targets: ['slime_green', 'slime_ash', 'poison_slime'], n: 6, label: 'Diệt Slime quanh làng' }],
    reward: { xp: 110, gold: 65, sp: 1, item: { slot: 'weapon', ilvl: 2, rar: 1 }, mats: { slime_gel: 2 } },
  },
  q_wolves: {
    name: 'Bầy Sói Đói', kind: 'main', giver: 'aldric', requires: ['q_slime'],
    offer: ['Đàn Sói Xám và Sói Bóng Đêm đã tràn vào Rừng Sâu phía Tây.', 'Hạ 6 con Sói để giải tỏa đường buôn bán! Dùng Shift để lăn né cú vồ của chúng.'],
    hint: 'Săn Sói Xám / Sói Bóng Đêm tại Rừng Sâu (Cấp 4–7).',
    done: ['Bầy sói đã rút lui! Nanh Sói ngươi nhặt được có thể mang tới Borin để rèn vũ khí mới.'],
    obj: [{ type: 'killGroup', targets: ['wolf', 'shadow_wolf'], n: 6, label: 'Săn Sói trong rừng sâu' }],
    reward: { xp: 280, gold: 120, sp: 1, item: { slot: 'armor', ilvl: 5, rar: 2 }, mats: { wolf_fang: 2 } },
  },
  q_relic: {
    name: 'Cổ Vật Phế Tích', kind: 'main', giver: 'rowan', requires: ['q_wolves'],
    offer: ['Ta phát hiện 3 Cổ Vật Đá phát sáng ở khu Phế Tích Cổ bên kia bờ Bắc Hồ Lam.', 'Cẩn thận Golem Rêu đang canh giữ! Thu hồi đủ 3 Cổ Vật về cho ta nhé.'],
    hint: 'Tìm 3 Cổ Vật phát sáng xanh ở Phế Tích phía Tây Bắc Hồ Lam (Cấp 4–7).',
    done: ['Cổ vật còn nguyên vẹn! Những ký tự này chỉ thẳng tới Hầm Ngục Tro Tàn phía Đông Bắc...'],
    obj: [{ type: 'collect', target: 'relic', n: 3, label: 'Thu hồi Cổ Vật Đá' }],
    reward: { xp: 400, gold: 150, sp: 1, mats: { stone_core: 1 } },
  },
  q_swamp: {
    name: 'Cỏ Huyết Đầm Lầy', kind: 'main', giver: 'mira', requires: ['q_slime'],
    offer: ['Khí độc từ Đầm Lầy Sương Độc (Đông Nam) khiến dân làng lâm bệnh.', 'Hãy hái giúp ta 4 bụi Cỏ Huyết phát sáng đỏ thẫm trong đầm lầy! Coi chừng Phù Thủy Đầm Lầy.'],
    hint: 'Hái 4 Cỏ Huyết trong Đầm Lầy Sương Độc (Cấp 8–11).',
    done: ['Đủ Cỏ Huyết rồi! Ta sẽ pha thuốc giải ngay. Nhận thêm vài bình Mana và bùa này đi.'],
    obj: [{ type: 'collect', target: 'herb', n: 4, label: 'Hái Cỏ Huyết' }],
    reward: { xp: 480, gold: 160, sp: 1, mp: 3, item: { slot: 'charm', ilvl: 8, rar: 2 } },
  },
  q_warden: {
    name: 'Vệ Binh Tro Tàn', kind: 'main', giver: 'borin', requires: ['q_relic', 'q_swamp'],
    offer: ['Muốn đánh bại Lãnh Chúa Tro, ngươi phải rèn được trang bị từ Lõi Đá Cổ.', 'Hãy hạ 2 Golem (Golem Rêu hoặc Đá Cổ) và tự tay Rèn 1 món đồ tại lò rèn của ta!'],
    hint: 'Hạ 2 Golem và rèn 1 trang bị trong tab Chế tạo ở Lò Rèn Borin.',
    done: ['Tay nghề của ta không làm ngươi thất vọng chứ? Cầm lấy Tim Tro Tàn này mà chiến đấu!'],
    obj: [
      { type: 'killGroup', targets: ['moss_golem', 'ash_golem'], n: 2, label: 'Hạ Golem đá' },
      { type: 'craft', target: 'any', n: 1, label: 'Rèn 1 trang bị tại Borin' },
    ],
    reward: { xp: 720, gold: 260, sp: 1, mats: { ember_heart: 1 } },
  },
  q_boss: {
    name: 'Lãnh Chúa Tro', kind: 'main', giver: 'aldric', requires: ['q_warden'],
    offer: ['Tất cả đã sẵn sàng. Con đường lên Cao Nguyên Tro (Đông Bắc) dẫn thẳng tới Hầm Ngục Tro Tàn.', 'Hạ gục Lãnh Chúa Tro (Cấp 16) để giải phóng thung lũng Embervale mãi mãi!'],
    hint: 'Chinh phục Hầm Ngục Tro Tàn (Đông Bắc) và hạ Lãnh Chúa Tro.',
    done: ['Ngươi đã mang ánh bình minh trở lại cho Embervale! Tên tuổi ngươi là huyền thoại bất diệt.'],
    obj: [{ type: 'killGroup', targets: ['boss'], n: 1, label: 'Hạ gục Lãnh Chúa Tro' }],
    reward: { xp: 2400, gold: 900, sp: 2, item: { slot: 'weapon', ilvl: 16, rar: 4 }, mats: { ember_heart: 2 } },
  },
  // Nhiệm vụ phụ & săn thưởng
  q_crates: {
    name: 'Hàng Tiếp Tế Thất Lạc', kind: 'side', giver: 'mira', requires: [],
    offer: ['Lũ quái làm vỡ xe thuốc quanh làng và bờ hồ. Hãy đập vỡ 4 thùng gỗ thất lạc giúp ta thu lại dược liệu!'],
    hint: 'Tấn công phá vỡ 4 thùng gỗ/hộp gỗ quanh làng và bờ hồ.',
    done: ['Cảm ơn ngươi! Hãy nhận vài bình máu và vàng nhé.'],
    obj: [{ type: 'crate', target: 'any', n: 4, label: 'Phá thùng gỗ tiếp tế' }],
    reward: { xp: 140, gold: 70, hp: 2, mats: { slime_gel: 2 } },
  },
  q_bats: {
    name: 'Màn Đêm Kinh Hoàng', kind: 'side', giver: 'rowan', requires: ['q_slime'],
    offer: ['Bầy Dơi Đầm Lầy & Dơi Huyết bay lượn suốt đêm làm binh lính không thể canh gác.', 'Diệt 8 con Dơi giúp ta, phần thưởng rất hậu hĩnh!'],
    hint: 'Tiêu diệt Dơi Đầm Lầy / Dơi Huyết ở Đông Nam (Cấp 8–11).',
    done: ['Bầu trời đầm lầy đã quang đãng hơn nhiều. Giữ lấy số Cánh Dơi thưởng thêm này!'],
    obj: [{ type: 'killGroup', targets: ['bat', 'blood_bat'], n: 8, label: 'Diệt Dơi Đầm Lầy / Huyết' }],
    reward: { xp: 420, gold: 150, sp: 1, mats: { bat_wing: 3 } },
  },
  q_forger: {
    name: 'Thợ Rèn Học Việc', kind: 'side', giver: 'borin', requires: [],
    offer: ['Ta cần thêm nguyên liệu để thử lửa lò mới. Mang cho ta 4 Nhựa Slime và 3 Nanh Sói nhé?'],
    hint: 'Thu thập Nhựa Slime (Slime) & Nanh Sói (Sói) để giao cho Borin.',
    done: ['Nguyên liệu rất tươi! Ta tặng ngươi một ít vàng và Điểm Kỹ Năng.'],
    obj: [{ type: 'mat', target: 'slime_gel', n: 4, label: 'Nhựa Slime' }, { type: 'mat', target: 'wolf_fang', n: 3, label: 'Nanh Sói' }],
    reward: { xp: 240, gold: 120, sp: 1, mats: { shadow_pelt: 1 } },
  },
  q_bounty: {
    name: 'Săn Tiền Thưởng (Lặp lại)', kind: 'bounty', giver: 'rowan', requires: ['q_wolves'], repeatable: true,
    offer: ['Có lệnh truy nã mới từ hội đồng Embervale! Diệt 6 quái tinh nhuệ hoặc xương cổ để lãnh thưởng lớn.'],
    hint: 'Săn quái vùng Rừng Sâu / Đầm Lầy / Cao Nguyên Tro (Sói Bóng Đêm, Xương, Phù Thủy, Hiệp Sĩ Tro).',
    done: ['Hoàn thành xuất sắc lệnh truy nã! Có thể nhận lại bất cứ lúc nào.'],
    obj: [{ type: 'killGroup', targets: ['shadow_wolf', 'swamp_witch', 'skeleton', 'skeleton_knight', 'ash_knight'], n: 6, label: 'Diệt quái tinh nhuệ / xương' }],
    reward: { xp: 520, gold: 220, mats: { bone_shard: 2, venom_sac: 1 } },
  },
};

export const NPCS = {
  aldric: { name: 'Trưởng Làng Aldric', role: 'quest', body: '#7c4c94', hair: '#e8e4dc', hat: 'none', beard: true, cloak: '#4d2b63', lines: ['Cầu cho ngọn lửa Embervale luôn rực sáng, lữ khách.', 'Mỗi khu vực ngoài kia có cấp quái khác nhau — hãy chuẩn bị thật kỹ trước khi tiến sâu!'] },
  borin: { name: 'Thợ Rèn Borin', role: 'shop', body: '#8f5829', hair: '#4a2e14', hat: 'none', apron: true, lines: ['Mang nguyên liệu quái rơi về đây, ta sẽ rèn cho ngươi Thần Binh Tro Tàn!', 'Mở tab Chế tạo trong cửa hàng để xem toàn bộ 12 công thức rèn vũ khí & giáp.'] },
  mira: { name: 'Thầy Thuốc Mira', role: 'quest', body: '#3c9b78', hair: '#92402c', hat: 'hood', cloak: '#25614b', lines: ['Ngươi bị thương à? Để ta chữa lành miễn phí cho.', 'Phá vỡ các thùng gỗ thất lạc quanh bờ hồ để tìm thêm dược liệu và vàng nhé.'] },
  rowan: { name: 'Lữ Khách Rowan', role: 'talk', body: '#465e8f', hair: '#2a2626', hat: 'cap', cloak: '#2d3f64', lines: ['Cao Nguyên Tro phía Đông Bắc đầy Xương Kiếm & Golem Đá Cổ (Cấp 12–14).', 'Hãy nâng điểm kỹ năng (phím K) và săn tiền thưởng để tăng sức mạnh nhanh nhất!'] },
};
