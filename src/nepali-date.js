/**
 * WellNews — नेपाली मिति (बिक्रम संवत्)
 * कुनै पनि मितिको वास्तविक बि.सं. रूप दिने साझा सहायक।
 * सबै गणना नेपाल समय (UTC+५:४५) मा गरिन्छ — प्रयोगकर्ता जहाँ भए पनि सही दिन देखिन्छ।
 */
import NepaliDate from 'nepali-date-converter'

const DIGITS = '०१२३४५६७८९'
const WEEKDAYS = ['आइतबार', 'सोमबार', 'मङ्गलबार', 'बुधबार', 'बिहिबार', 'शुक्रबार', 'शनिबार']
const MONTHS = ['बैशाख', 'जेठ', 'असार', 'श्रावण', 'भदौ', 'असोज', 'कात्तिक', 'मंसिर', 'पुष', 'माघ', 'फाल्गुन', 'चैत्र']
const NPT_OFFSET_MS = (5 * 60 + 45) * 60 * 1000

export function nepaliDigits(n) {
  return String(n).replace(/\d/g, d => DIGITS[Number(d)])
}

/** इनपुटलाई नेपाल समयको "स्थानीय" Date मा रूपान्तरण गर्छ */
function toNptDate(value) {
  const d = value instanceof Date ? value : (value ? new Date(value) : new Date())
  if (Number.isNaN(d.getTime())) return null
  const shifted = new Date(d.getTime() + NPT_OFFSET_MS)
  return new Date(
    shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate(),
    shifted.getUTCHours(), shifted.getUTCMinutes(), shifted.getUTCSeconds()
  )
}

function parts(value) {
  const d = toNptDate(value)
  if (!d) return null
  try {
    const n = new NepaliDate(d)
    return { day: n.getDay(), date: n.getDate(), month: n.getMonth(), year: n.getYear() }
  } catch {
    return null
  }
}

/** "आइतबार, १३ मंसिर २०८३" */
export function nepaliDateFull(value) {
  const p = parts(value)
  return p ? `${WEEKDAYS[p.day]}, ${nepaliDigits(p.date)} ${MONTHS[p.month]} ${nepaliDigits(p.year)}` : ''
}

/** "१३ मंसिर २०८३" */
export function nepaliDateShort(value) {
  const p = parts(value)
  return p ? `${nepaliDigits(p.date)} ${MONTHS[p.month]} ${nepaliDigits(p.year)}` : ''
}

/** नेपाल समयमा "०८:५५:३१" */
export function nepaliClock(value) {
  const d = toNptDate(value)
  if (!d) return '—'
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const ss = String(d.getSeconds()).padStart(2, '0')
  return `${nepaliDigits(hh)}:${nepaliDigits(mm)}:${nepaliDigits(ss)}`
}
