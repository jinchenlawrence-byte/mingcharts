// 桃花（咸池）、紅鸞、天喜查表 —— 單一事實源。
// 排盤引擎（src/lib/paipan.ts）與 2027 桃花查詢共用本表，避免兩份口訣漂移。
// 本檔不依賴排盤引擎或任何伺服器模組，可安全匯入客戶端。

export type SanHeGroup = '申子辰' | '寅午戌' | '巳酉丑' | '亥卯未'

export const ZHI_ORDER: readonly string[] = [
  '子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'
]

/** 三合局歸屬：每支所屬三合局 */
export const SAN_HE_GROUP: Record<string, SanHeGroup> = {
  '申': '申子辰', '子': '申子辰', '辰': '申子辰',
  '寅': '寅午戌', '午': '寅午戌', '戌': '寅午戌',
  '巳': '巳酉丑', '酉': '巳酉丑', '丑': '巳酉丑',
  '亥': '亥卯未', '卯': '亥卯未', '未': '亥卯未'
}

/** 桃花（咸池）：「申子辰在酉，寅午戌在卯，巳酉丑在午，亥卯未在子」（年支/日支起） */
export const TAO_HUA: Record<SanHeGroup, string> = {
  '申子辰': '酉', '寅午戌': '卯', '巳酉丑': '午', '亥卯未': '子'
}

/** 紅鸞（年支起，卯上起子逆行）：子卯、丑寅、寅丑、卯子、辰亥、巳戌、午酉、未申、申未、酉午、戌巳、亥辰 */
export const HONG_LUAN: Record<string, string> = {
  '子': '卯', '丑': '寅', '寅': '丑', '卯': '子', '辰': '亥', '巳': '戌',
  '午': '酉', '未': '申', '申': '未', '酉': '午', '戌': '巳', '亥': '辰'
}

/** 天喜（紅鸞之對沖，年支起） */
export const TIAN_XI: Record<string, string> = {
  '子': '酉', '丑': '申', '寅': '未', '卯': '午', '辰': '巳', '巳': '辰',
  '午': '卯', '未': '寅', '申': '丑', '酉': '子', '戌': '亥', '亥': '戌'
}

export function isZhi(value: unknown): value is string {
  return typeof value === 'string' && ZHI_ORDER.includes(value)
}

export function sanHeGroupOf(zhi: string): SanHeGroup | null {
  return SAN_HE_GROUP[zhi] ?? null
}

export function taoHuaOf(zhi: string): string | null {
  const group = SAN_HE_GROUP[zhi]
  return group ? TAO_HUA[group] : null
}

export function hongLuanOf(zhi: string): string | null {
  return HONG_LUAN[zhi] ?? null
}

export function tianXiOf(zhi: string): string | null {
  return TIAN_XI[zhi] ?? null
}
