'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'

type Participant = {
  id: string
  name: string
  type: 'player' | 'enemy'
  roll: number | null
  has_acted: boolean
  has_assisted: boolean
  hp: number | null
  maxHp: number | null
  conditions: string[]
  notes: string
  deathSaves?: { successes: number; failures: number }
}

const CONDITION_OPTIONS = [
  'Blinded', 'Charmed', 'Deafened', 'Frightened', 'Grappled',
  'Incapacitated', 'Invisible', 'Paralyzed', 'Petrified',
  'Poisoned', 'Prone', 'Restrained', 'Stunned', 'Unconscious',
  'Concentrating', 'Bloodied'
]

export default function GMPage() {
  const [password, setPassword] = useState('')
  const [authenticated, setAuthenticated] = useState(false)
  const [game, setGame] = useState<any>(null)
  const [actions, setActions] = useState<any[]>([])
  const [assists, setAssists] = useState<any[]>([])
  const [enemyName, setEnemyName] = useState('')
  const [enemyHp, setEnemyHp] = useState('')
  const [gmNotes, setGmNotes] = useState('')
  const [copyText, setCopyText] = useState('')
  const [lastRolls, setLastRolls] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!authenticated) return
    loadData()
    const channel = supabase
      .channel('gm-changes')
      .on('postgres_changes', { event: '*', schema: 'public' }, () => loadData())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [authenticated])

  async function loadData() {
    const { data: g } = await supabase.from('game_state').select('*').eq('id', 1).single()
    setGame(g)
    setGmNotes(g?.gm_notes || '')

    if (g) {
      const { data: a } = await supabase
        .from('actions')
        .select('*')
        .eq('round_number', g.round_number)
        .order('created_at')
      setActions(a || [])

      const { data: as } = await supabase
        .from('assists')
        .select('*')
        .eq('round_number', g.round_number)
      setAssists(as || [])
    }
  }

  const login = () => {
    if (password === process.env.NEXT_PUBLIC_GM_PASSWORD) {
      setAuthenticated(true)
    } else {
      alert('Wrong password')
    }
  }

  const initiative: Participant[] = (game?.initiative || []).map((p: any) => ({
    hp: null,
    maxHp: null,
    conditions: [],
    notes: '',
    deathSaves: { successes: 0, failures: 0 },
    ...p
  }))

  const current = initiative[game?.current_index] || null

  const updateInitiative = async (updated: Participant[]) => {
    await supabase.from('game_state').update({ initiative: updated }).eq('id', 1)
  }

  const addEnemy = async () => {
    if (!enemyName.trim()) return
    const roll = Math.floor(Math.random() * 6) + 1 + Math.floor(Math.random() * 6) + 1
    const hpVal = enemyHp ? parseInt(enemyHp) : null
    const updated = [...initiative, {
      id: crypto.randomUUID(),
      name: enemyName.trim(),
      type: 'enemy' as const,
      roll,
      has_acted: false,
      has_assisted: false,
      hp: hpVal,
      maxHp: hpVal,
      conditions: [],
      notes: '',
      deathSaves: { successes: 0, failures: 0 }
    }]
    await updateInitiative(updated)
    setEnemyName('')
    setEnemyHp('')
  }

  const removeParticipant = async (id: string) => {
    const updated = initiative.filter(p => p.id !== id)
    await updateInitiative(updated)
  }

  const reRoll = async (id: string) => {
    const roll = Math.floor(Math.random() * 6) + 1 + Math.floor(Math.random() * 6) + 1
    const updated = initiative.map(p => p.id === id ? { ...p, roll } : p)
    await updateInitiative(updated)
  }

  const updateField = async (id: string, field: string, value: any) => {
    const updated = initiative.map(p => p.id === id ? { ...p, [field]: value } : p)
    await updateInitiative(updated)
  }

  const adjustHp = async (id: string, amount: number) => {
    const p = initiative.find(x => x.id === id)
    if (!p || p.hp === null) return
    const newHp = Math.max(0, (p.hp || 0) + amount)
    const updated = initiative.map(x => {
      if (x.id !== id) return x
      const next = { ...x, hp: newHp }
      if (newHp > 0) {
        next.deathSaves = { successes: 0, failures: 0 }
      }
      return next
    })
    await updateInitiative(updated)
  }

  const toggleCondition = async (id: string, condition: string) => {
    const p = initiative.find(x => x.id === id)
    if (!p) return
    const has = p.conditions.includes(condition)
    const newConditions = has
      ? p.conditions.filter(c => c !== condition)
      : [...p.conditions, condition]
    await updateField(id, 'conditions', newConditions)
  }

  const updateDeathSave = async (id: string, type: 'success' | 'failure', delta: number) => {
    const p = initiative.find(x => x.id === id)
    if (!p) return
    const current = p.deathSaves || { successes: 0, failures: 0 }
    const next = {
      successes: type === 'success' ? Math.max(0, Math.min(3, current.successes + delta)) : current.successes,
      failures: type === 'failure' ? Math.max(0, Math.min(3, current.failures + delta)) : current.failures
    }

    if (next.successes >= 3) {
      const updated = initiative.map(x => {
        if (x.id !== id) return x
        return {
          ...x,
          hp: 1,
          deathSaves: { successes: 0, failures: 0 }
        }
      })
      await updateInitiative(updated)
      return
    }

    await updateField(id, 'deathSaves', next)
  }

  const rollForEnemy = async (id: string, type: '2d6' | 'd20' | 'd20+3' | 'd20+5' | 'd20+8') => {
    let result = ''
    if (type === '2d6') {
      const r1 = Math.floor(Math.random() * 6) + 1
      const r2 = Math.floor(Math.random() * 6) + 1
      result = `2d6: ${r1}+${r2}=${r1 + r2}`
    } else if (type === 'd20') {
      const r = Math.floor(Math.random() * 20) + 1
      result = `d20: ${r}`
    } else if (type === 'd20+3') {
      const r = Math.floor(Math.random() * 20) + 1
      result = `d20+3: ${r}+3=${r + 3}`
    } else if (type === 'd20+5') {
      const r = Math.floor(Math.random() * 20) + 1
      result = `d20+5: ${r}+5=${r + 5}`
    } else if (type === 'd20+8') {
      const r = Math.floor(Math.random() * 20) + 1
      result = `d20+8: ${r}+8=${r + 8}`
    }

    setLastRolls(prev => ({ ...prev, [id]: result }))

    const p = initiative.find(x => x.id === id)
    if (p) {
      const newNotes = p.notes ? `${p.notes} | ${result}` : result
      await updateField(id, 'notes', newNotes)
    }
  }

  const sortByRolls = async () => {
    const sorted = [...initiative].sort((a, b) => (b.roll || 0) - (a.roll || 0))
    await supabase.from('game_state').update({
      initiative: sorted,
      current_index: 0
    }).eq('id', 1)
  }

  const nextTurn = async () => {
    let next = (game?.current_index || 0) + 1
    if (next >= initiative.length) next = 0
    await supabase.from('game_state').update({ current_index: next }).eq('id', 1)
  }

  const waitCurrent = async () => {
    if (!current) return
    const updated = [...initiative]
    const currentIdx = game.current_index
    const [person] = updated.splice(currentIdx, 1)
    const newPos = Math.min(currentIdx + 1, updated.length)
    updated.splice(newPos, 0, person)
    await supabase.from('game_state').update({
      initiative: updated,
      current_index: currentIdx
    }).eq('id', 1)
  }

  const newRound = async () => {
    const reset = initiative.map(p => ({
      ...p,
      has_acted: false,
      has_assisted: false,
      roll: p.type === 'enemy' ? p.roll : null
    }))
    await supabase.from('game_state').update({
      initiative: reset,
      current_index: 0,
      round_number: (game?.round_number || 1) + 1
    }).eq('id', 1)
  }

  const saveNotes = async () => {
    await supabase.from('game_state').update({ gm_notes: gmNotes }).eq('id', 1)
    alert('Notes saved')
  }

  const generateCopy = () => {
    let text = `Round ${game?.round_number}\n\n`
    actions.forEach((a, i) => {
      text += `${i + 1}. ${a.player_name}: ${a.action_text}\n`
      const related = assists.filter(as => as.action_id === a.id)
      related.forEach(as => {
        text += `   - Assisted by ${as.helper_name}: ${as.help_description}\n`
      })
      text += '\n'
    })
    if (gmNotes) text += `GM Notes: ${gmNotes}\n`
    setCopyText(text)
    navigator.clipboard.writeText(text)
    alert('Copied!')
  }

  const resetEverything = async () => {
    if (!confirm('Reset EVERYTHING? This cannot be undone.')) return

    await supabase.from('game_state').update({
      initiative: [],
      current_index: 0,
      round_number: 1,
      gm_notes: ''
    }).eq('id', 1)

    await supabase.from('actions').delete().neq('id', 0)
    await supabase.from('assists').delete().neq('id', 0)

    setGmNotes('')
    setCopyText('')
    setLastRolls({})
    alert('Everything has been reset.')
  }

  const panel = "bg-white text-black border-4 border-black rounded-sm shadow-[4px_4px_0_#000]"
  const yellowBtn = "bg-yellow-400 hover:bg-yellow-300 border-4 border-black font-bold"
  const redBtn = "bg-red-500 hover:bg-red-400 text-white border-4 border-black font-bold"
  const greenBtn = "bg-green-500 hover:bg-green-400 text-white border-4 border-black font-bold"
  const blueBtn = "bg-blue-500 hover:bg-blue-400 text-white border-4 border-black font-bold"
  const purpleBtn = "bg-purple-500 hover:bg-purple-400 text-white border-4 border-black font-bold"
  const grayBtn = "bg-gray-400 hover:bg-gray-300 border-4 border-black font-bold"

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-neutral-200 flex flex-col items-center justify-center p-8">
        <link href="https://fonts.googleapis.com/css2?family=Bangers&family=Comic+Neue:wght@700&display=swap" rel="stylesheet" />
        <h1 className="text-5xl md:text-7xl text-yellow-400 mb-8 tracking-wide drop-shadow-[3px_3px_0_#000]" style={{ fontFamily: 'Bangers, cursive' }}>
          An A.I. True Story
        </h1>
        <div className={`w-full max-w-md p-8 ${panel}`}>
          <h2 className="text-3xl font-bold mb-6 text-center" style={{ fontFamily: 'Bangers, cursive' }}>GM LOGIN</h2>
          <input
            type="password"
            className="w-full p-4 border-4 border-black mb-4 text-xl"
            placeholder="Password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && login()}
          />
          <button onClick={login} className={`w-full py-4 text-2xl ${blueBtn}`} style={{ fontFamily: 'Bangers, cursive' }}>
            ENTER
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-neutral-200 text-black p-6 md:p-10" style={{ fontFamily: 'Comic Neue, cursive' }}>
      <link href="https://fonts.googleapis.com/css2?family=Bangers&family=Comic+Neue:wght@700&display=swap" rel="stylesheet" />
      
      <div className="max-w-6xl mx-auto space-y-6">

        <div className="text-center">
          <h1 className="text-5xl md:text-7xl text-yellow-400 tracking-wide drop-shadow-[3px_3px_0_#000]" style={{ fontFamily: 'Bangers, cursive' }}>
            An A.I. True Story
          </h1>
          <div className="text-2xl font-bold mt-2">GM CONTROL — Round {game?.round_number || 1}</div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button onClick={sortByRolls} className={`px-6 py-4 text-xl ${blueBtn}`} style={{ fontFamily: 'Bangers, cursive' }}>SORT BY ROLLS</button>
          <button onClick={nextTurn} className={`px-6 py-4 text-xl ${greenBtn}`} style={{ fontFamily: 'Bangers, cursive' }}>NEXT TURN</button>
          <button onClick={waitCurrent} className={`px-6 py-4 text-xl ${grayBtn}`} style={{ fontFamily: 'Bangers, cursive' }}>WAIT</button>
          <button onClick={newRound} className={`px-6 py-4 text-xl ${purpleBtn}`} style={{ fontFamily: 'Bangers, cursive' }}>NEW ROUND</button>
          <button onClick={generateCopy} className={`px-6 py-4 text-xl ${yellowBtn}`} style={{ fontFamily: 'Bangers, cursive' }}>COPY FOR GROK</button>
        </div>

        <div className={`p-5 ${panel}`}>
          <h2 className="text-2xl font-bold mb-4" style={{ fontFamily: 'Bangers, cursive' }}>ADD ENEMY</h2>
          <div className="flex flex-wrap gap-3">
            <input
              className="flex-1 min-w-[180px] p-3 border-4 border-black text-lg"
              placeholder="Enemy name"
              value={enemyName}
              onChange={e => setEnemyName(e.target.value)}
            />
            <input
              className="w-28 p-3 border-4 border-black text-lg text-center"
              placeholder="HP"
              value={enemyHp}
              onChange={e => setEnemyHp(e.target.value)}
            />
            <button onClick={addEnemy} className={`px-6 py-3 text-xl ${redBtn}`} style={{ fontFamily: 'Bangers, cursive' }}>
              ADD ENEMY
            </button>
          </div>
        </div>

        <div className={`p-5 ${panel}`}>
          <h2 className="text-3xl font-bold mb-5" style={{ fontFamily: 'Bangers, cursive' }}>INITIATIVE ORDER</h2>

          <div className="space-y-4">
            {initiative.length === 0 && <p className="text-gray-600 text-lg">No participants yet.</p>}
            {initiative.map((p, i) => {
              const isDying = p.hp !== null && p.hp <= 0
              const ds = p.deathSaves || { successes: 0, failures: 0 }

              return (
                <div
                  key={p.id}
                  className={`p-4 border-4 border-black ${
                    isDying ? 'bg-red-200' : i === game?.current_index ? 'bg-yellow-200' : 'bg-gray-100'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-2xl font-bold" style={{ fontFamily: 'Bangers, cursive' }}>{p.name}</span>
                      {p.type === 'enemy' && <span className="text-sm font-bold text-red-700">(ENEMY)</span>}
                      {p.has_acted && <span className="text-xs bg-blue-600 text-white px-2 py-1 border-2 border-black">ACTED</span>}
                      {p.has_assisted && <span className="text-xs bg-purple-600 text-white px-2 py-1 border-2 border-black">ASSISTED</span>}
                      {isDying && <span className="text-xs bg-red-600 text-white px-2 py-1 border-2 border-black">DYING</span>}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xl font-bold">Init: {p.roll ?? '—'}</span>
                      <button onClick={() => reRoll(p.id)} className={`px-3 py-1 ${grayBtn}`}>Re-roll</button>
                      {p.type === 'enemy' && (
                        <button onClick={() => removeParticipant(p.id)} className={`px-3 py-1 ${redBtn}`}>Remove</button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 mb-3 text-lg font-bold">
                    <span>HP:</span>
                    <input
                      type="number"
                      className="w-20 p-1 border-4 border-black text-center"
                      value={p.hp ?? ''}
                      onChange={e => updateField(p.id, 'hp', e.target.value === '' ? null : parseInt(e.target.value))}
                    />
                    <span>/</span>
                    <input
                      type="number"
                      className="w-20 p-1 border-4 border-black text-center"
                      value={p.maxHp ?? ''}
                      onChange={e => updateField(p.id, 'maxHp', e.target.value === '' ? null : parseInt(e.target.value))}
                    />
                    <button onClick={() => adjustHp(p.id, -1)} className={`px-2 py-1 ${redBtn}`}>-1</button>
                    <button onClick={() => adjustHp(p.id, -5)} className={`px-2 py-1 ${redBtn}`}>-5</button>
                    <button onClick={() => adjustHp(p.id, -10)} className={`px-2 py-1 ${redBtn}`}>-10</button>
                    <button onClick={() => adjustHp(p.id, 1)} className={`px-2 py-1 ${greenBtn}`}>+1</button>
                    <button onClick={() => adjustHp(p.id, 5)} className={`px-2 py-1 ${greenBtn}`}>+5</button>
                    <button onClick={() => adjustHp(p.id, 10)} className={`px-2 py-1 ${greenBtn}`}>+10</button>
                  </div>

                  {isDying && (
                    <div className="mb-4 p-4 bg-red-300 border-4 border-black">
                      <div className="text-xl font-bold mb-2" style={{ fontFamily: 'Bangers, cursive' }}>DEATH SAVES — {p.name}</div>
                      <div className="flex flex-wrap gap-6 text-lg font-bold">
                        <div>
                          <div className="text-green-800">Successes: {ds.successes}/3</div>
                          <div className="flex gap-2 mt-1">
                            <button onClick={() => updateDeathSave(p.id, 'success', 1)} className={`px-3 py-1 ${greenBtn}`}>+</button>
                            <button onClick={() => updateDeathSave(p.id, 'success', -1)} className={`px-3 py-1 ${grayBtn}`}>−</button>
                          </div>
                        </div>
                        <div>
                          <div className="text-red-800">Failures: {ds.failures}/3</div>
                          <div className="flex gap-2 mt-1">
                            <button onClick={() => updateDeathSave(p.id, 'failure', 1)} className={`px-3 py-1 ${redBtn}`}>+</button>
                            <button onClick={() => updateDeathSave(p.id, 'failure', -1)} className={`px-3 py-1 ${grayBtn}`}>−</button>
                          </div>
                        </div>
                      </div>
                      {ds.failures >= 3 && <div className="mt-2 text-red-900 text-xl font-bold">DEAD</div>}
                    </div>
                  )}

                  <div className="mb-3">
                    <div className="font-bold mb-1">Conditions</div>
                    <div className="flex flex-wrap gap-1">
                      {CONDITION_OPTIONS.map(c => (
                        <button
                          key={c}
                          onClick={() => toggleCondition(p.id, c)}
                          className={`px-2 py-1 text-sm border-2 border-black font-bold ${
                            p.conditions.includes(c) ? 'bg-orange-400' : 'bg-gray-200'
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>

                  {p.type === 'enemy' && (
                    <div className="mb-3 p-3 bg-yellow-100 border-4 border-black">
                      <div className="font-bold mb-2">Roll for this enemy</div>
                      <div className="flex flex-wrap gap-2 mb-2">
                        <button onClick={() => rollForEnemy(p.id, '2d6')} className={`px-3 py-1 ${yellowBtn}`}>2d6</button>
                        <button onClick={() => rollForEnemy(p.id, 'd20')} className={`px-3 py-1 ${yellowBtn}`}>d20</button>
                        <button onClick={() => rollForEnemy(p.id, 'd20+3')} className={`px-3 py-1 ${yellowBtn}`}>d20+3</button>
                        <button onClick={() => rollForEnemy(p.id, 'd20+5')} className={`px-3 py-1 ${yellowBtn}`}>d20+5</button>
                        <button onClick={() => rollForEnemy(p.id, 'd20+8')} className={`px-3 py-1 ${yellowBtn}`}>d20+8</button>
                      </div>
                      {lastRolls[p.id] && (
                        <div className="text-xl font-bold">{lastRolls[p.id]}</div>
                      )}
                    </div>
                  )}

                  <input
                    className="w-full p-2 border-4 border-black text-lg"
                    placeholder="Notes..."
                    value={p.notes || ''}
                    onChange={e => updateField(p.id, 'notes', e.target.value)}
                  />
                </div>
              )
            })}
          </div>
        </div>

        <div className={`p-5 ${panel}`}>
          <h2 className="text-2xl font-bold mb-3" style={{ fontFamily: 'Bangers, cursive' }}>GM NOTES (FOR GROK)</h2>
          <textarea
            className="w-full p-3 border-4 border-black h-32 text-lg mb-3"
            value={gmNotes}
            onChange={e => setGmNotes(e.target.value)}
            placeholder="Scene notes, reminders..."
          />
          <button onClick={saveNotes} className={`px-5 py-2 text-xl ${grayBtn}`} style={{ fontFamily: 'Bangers, cursive' }}>
            SAVE NOTES
          </button>
        </div>

        <div className={`p-5 ${panel}`}>
          <h2 className="text-2xl font-bold mb-3" style={{ fontFamily: 'Bangers, cursive' }}>ACTIONS THIS ROUND</h2>
          {actions.length === 0 ? (
            <p className="text-gray-600">No actions yet.</p>
          ) : (
            <div className="space-y-3">
              {actions.map((a, i) => {
                const related = assists.filter(as => as.action_id === a.id)
                return (
                  <div key={a.id} className="p-3 border-4 border-black bg-gray-100">
                    <div className="text-xl font-bold" style={{ fontFamily: 'Bangers, cursive' }}>{i + 1}. {a.player_name}</div>
                    <div className="mt-1">{a.action_text}</div>
                    {related.map(as => (
                      <div key={as.id} className="text-sm font-bold text-green-800 mt-1">
                        → {as.helper_name}: {as.help_description}
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* RESET BUTTON */}
        <div className={`p-5 ${panel}`}>
          <button
            onClick={resetEverything}
            className={`w-full py-4 text-2xl ${redBtn}`}
            style={{ fontFamily: 'Bangers, cursive' }}
          >
            RESET EVERYTHING
          </button>
        </div>

        {copyText && (
          <pre className={`p-4 text-sm whitespace-pre-wrap ${panel}`}>
            {copyText}
          </pre>
        )}
      </div>
    </div>
  )
}
