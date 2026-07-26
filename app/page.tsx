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

export default function PlayerPage() {
  const [playerName, setPlayerName] = useState('')
  const [nameInput, setNameInput] = useState('')
  const [game, setGame] = useState<any>(null)
  const [actions, setActions] = useState<any[]>([])
  const [assists, setAssists] = useState<any[]>([])
  const [actionText, setActionText] = useState('')
  const [helpText, setHelpText] = useState('')
  const [diceResult, setDiceResult] = useState<string | null>(null)

  useEffect(() => {
    const saved = localStorage.getItem('playerName')
    if (saved) setPlayerName(saved)
  }, [])

  useEffect(() => {
    loadData()
    const channel = supabase
      .channel('public-changes')
      .on('postgres_changes', { event: '*', schema: 'public' }, () => loadData())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])

  async function loadData() {
    const { data: g } = await supabase.from('game_state').select('*').eq('id', 1).single()
    setGame(g)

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

  const initiative: Participant[] = (game?.initiative || []).map((p: any) => ({
    hp: null,
    maxHp: null,
    conditions: [],
    notes: '',
    deathSaves: { successes: 0, failures: 0 },
    ...p
  }))

  const current = initiative[game?.current_index] || null
  const isMyTurn = current?.name === playerName && current?.type === 'player'
  const me = initiative.find(p => p.name === playerName)
  const hasAssisted = me?.has_assisted || false
  const hasActed = me?.has_acted || false

  const join = () => {
    const name = nameInput.trim()
    if (!name) return
    setPlayerName(name)
    localStorage.setItem('playerName', name)
  }

  const rollInitiative = async () => {
    if (!playerName || !game) return
    const roll = Math.floor(Math.random() * 6) + 1 + Math.floor(Math.random() * 6) + 1

    const updated = [...initiative]
    const existing = updated.find(p => p.name === playerName)

    if (existing) {
      existing.roll = roll
    } else {
      updated.push({
        id: crypto.randomUUID(),
        name: playerName,
        type: 'player',
        roll,
        has_acted: false,
        has_assisted: false,
        hp: null,
        maxHp: null,
        conditions: [],
        notes: '',
        deathSaves: { successes: 0, failures: 0 }
      })
    }

    await supabase.from('game_state').update({ initiative: updated }).eq('id', 1)
  }

  const submitAction = async () => {
    if (!actionText.trim() || !isMyTurn) return

    await supabase.from('actions').insert({
      round_number: game.round_number,
      player_name: playerName,
      action_text: actionText.trim()
    })

    const updated = initiative.map(p =>
      p.name === playerName ? { ...p, has_acted: true } : p
    )

    let nextIndex = game.current_index + 1
    if (nextIndex >= updated.length) nextIndex = 0

    await supabase.from('game_state').update({
      initiative: updated,
      current_index: nextIndex
    }).eq('id', 1)

    setActionText('')
  }

  const wait = async () => {
    if (!isMyTurn || !current) return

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

  const assist = async (actionId: number) => {
    if (!helpText.trim() || hasAssisted) return

    await supabase.from('assists').insert({
      round_number: game.round_number,
      action_id: actionId,
      helper_name: playerName,
      help_description: helpText.trim()
    })

    const updated = initiative.map(p =>
      p.name === playerName ? { ...p, has_assisted: true } : p
    )
    await supabase.from('game_state').update({ initiative: updated }).eq('id', 1)
    setHelpText('')
  }

  const roll2d6 = () => {
    const r1 = Math.floor(Math.random() * 6) + 1
    const r2 = Math.floor(Math.random() * 6) + 1
    setDiceResult(`${r1} + ${r2} = ${r1 + r2}`)
  }

  const rollD20 = () => {
    const r = Math.floor(Math.random() * 20) + 1
    setDiceResult(`d20: ${r}`)
  }

  // Shared comic styles
  const panel = "bg-white text-black border-4 border-black rounded-sm shadow-[4px_4px_0_#000]"
  const yellowPanel = "bg-yellow-300 text-black border-4 border-black rounded-sm shadow-[4px_4px_0_#000]"
  const greenPanel = "bg-green-300 text-black border-4 border-black rounded-sm shadow-[4px_4px_0_#000]"
  const redPanel = "bg-red-300 text-black border-4 border-black rounded-sm shadow-[4px_4px_0_#000]"

  if (!playerName) {
    return (
      <div className="min-h-screen bg-neutral-200 flex flex-col items-center justify-center p-6">
        <link href="https://fonts.googleapis.com/css2?family=Bangers&family=Comic+Neue:wght@700&display=swap" rel="stylesheet" />
        <h1 className="text-5xl md:text-7xl text-yellow-400 mb-8 tracking-wide drop-shadow-[3px_3px_0_#000]" style={{ fontFamily: 'Bangers, cursive' }}>
          An A.I. True Story
        </h1>
        <div className={`w-full max-w-md p-8 ${panel}`}>
          <h2 className="text-3xl font-bold mb-6 text-center" style={{ fontFamily: 'Bangers, cursive' }}>Join Session</h2>
          <input
            className="w-full p-3 border-4 border-black mb-4 text-lg"
            placeholder="Character name"
            value={nameInput}
            onChange={e => setNameInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && join()}
            style={{ fontFamily: 'Comic Neue, cursive' }}
          />
          <button
            onClick={join}
            className="w-full bg-blue-500 hover:bg-blue-400 text-white py-3 border-4 border-black font-bold text-xl"
            style={{ fontFamily: 'Bangers, cursive' }}
          >
            JOIN!
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-neutral-200 text-black p-4 md:p-6" style={{ fontFamily: 'Comic Neue, cursive' }}>
      <link href="https://fonts.googleapis.com/css2?family=Bangers&family=Comic+Neue:wght@700&display=swap" rel="stylesheet" />
      
      <div className="max-w-2xl mx-auto space-y-5">

        {/* Title */}
        <div className="text-center">
          <h1 className="text-4xl md:text-6xl text-yellow-400 tracking-wide drop-shadow-[3px_3px_0_#000]" style={{ fontFamily: 'Bangers, cursive' }}>
            An A.I. True Story
          </h1>
        </div>

        {/* Header Panel */}
        <div className={`p-4 flex justify-between items-start ${panel}`}>
          <div>
            <div className="text-sm font-bold">Playing as</div>
            <div className="text-2xl font-bold" style={{ fontFamily: 'Bangers, cursive' }}>{playerName}</div>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold">Round {game?.round_number || 1}</div>
            <div className="text-lg font-bold">
              Current:{' '}
              <span className={isMyTurn ? 'text-green-700' : 'text-red-700'}>
                {current?.name || '—'}
              </span>
            </div>
          </div>
        </div>

        {isMyTurn && !hasActed && (
          <div className={`p-4 text-center text-xl font-bold ${greenPanel}`} style={{ fontFamily: 'Bangers, cursive' }}>
            IT IS YOUR TURN — ACT OR WAIT!
          </div>
        )}

        {/* Initiative Order */}
        <div className={`p-4 ${panel}`}>
          <h2 className="text-2xl font-bold mb-3" style={{ fontFamily: 'Bangers, cursive' }}>Initiative Order</h2>
          {initiative.length === 0 ? (
            <p className="text-gray-600">No one has rolled yet.</p>
          ) : (
            <div className="space-y-2">
              {initiative.map((p, i) => {
                const isDying = p.hp !== null && p.hp <= 0
                const ds = p.deathSaves || { successes: 0, failures: 0 }

                return (
                  <div
                    key={p.id}
                    className={`p-3 border-4 border-black ${
                      isDying ? 'bg-red-200' : i === game?.current_index ? 'bg-yellow-200' : 'bg-gray-100'
                    }`}
                  >
                    <div className="flex justify-between items-center">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-lg" style={{ fontFamily: 'Bangers, cursive' }}>{p.name}</span>
                        {p.type === 'enemy' && <span className="text-xs font-bold text-red-700">(ENEMY)</span>}
                        {p.has_acted && <span className="text-xs bg-blue-600 text-white px-2 py-0.5 border-2 border-black">ACTED</span>}
                        {p.has_assisted && <span className="text-xs bg-purple-600 text-white px-2 py-0.5 border-2 border-black">ASSISTED</span>}
                        {isDying && <span className="text-xs bg-red-600 text-white px-2 py-0.5 border-2 border-black">DYING</span>}
                      </div>
                      <span className="font-bold">{p.roll ?? '—'}</span>
                    </div>

                    <div className="flex flex-wrap gap-2 mt-1 text-sm font-bold">
                      {(p.hp !== null || p.maxHp !== null) && (
                        <span>HP: {p.hp ?? '?'} / {p.maxHp ?? '?'}</span>
                      )}
                      {p.conditions?.length > 0 && (
                        <span className="text-orange-700">{p.conditions.join(', ')}</span>
                      )}
                    </div>

                    {isDying && (
                      <div className="mt-2 text-sm font-bold">
                        <span className="text-green-700">Successes: {ds.successes}/3</span>
                        <span className="mx-2">•</span>
                        <span className="text-red-700">Failures: {ds.failures}/3</span>
                        {ds.failures >= 3 && <span className="ml-2 text-red-800 font-bold">DEAD</span>}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Dice */}
        <div className={`p-4 flex flex-wrap gap-3 items-center ${panel}`}>
          <button onClick={roll2d6} className="bg-yellow-400 hover:bg-yellow-300 border-4 border-black px-4 py-2 font-bold" style={{ fontFamily: 'Bangers, cursive' }}>
            2d6
          </button>
          <button onClick={rollD20} className="bg-yellow-400 hover:bg-yellow-300 border-4 border-black px-4 py-2 font-bold" style={{ fontFamily: 'Bangers, cursive' }}>
            d20
          </button>
          <button
            onClick={() => alert('Fate Token used! Grok will track it.')}
            className="bg-purple-500 hover:bg-purple-400 text-white border-4 border-black px-4 py-2 font-bold"
            style={{ fontFamily: 'Bangers, cursive' }}
          >
            Fate Token
          </button>
          {diceResult && <span className="text-xl font-bold ml-2">{diceResult}</span>}
        </div>

        {!me?.roll && (
          <button
            onClick={rollInitiative}
            className="w-full bg-indigo-500 hover:bg-indigo-400 text-white py-4 border-4 border-black text-2xl font-bold"
            style={{ fontFamily: 'Bangers, cursive' }}
          >
            ROLL INITIATIVE!
          </button>
        )}

        {isMyTurn && !hasActed && (
          <div className={`p-5 space-y-4 ${panel}`}>
            <label className="block font-bold text-xl" style={{ fontFamily: 'Bangers, cursive' }}>Your Action</label>
            <textarea
              className="w-full p-3 border-4 border-black h-28 text-lg"
              value={actionText}
              onChange={e => setActionText(e.target.value)}
              placeholder="What do you do?"
            />
            <div className="flex gap-3">
              <button onClick={submitAction} className="flex-1 bg-green-500 hover:bg-green-400 text-white py-3 border-4 border-black font-bold text-xl" style={{ fontFamily: 'Bangers, cursive' }}>
                SUBMIT
              </button>
              <button onClick={wait} className="flex-1 bg-gray-400 hover:bg-gray-300 py-3 border-4 border-black font-bold text-xl" style={{ fontFamily: 'Bangers, cursive' }}>
                WAIT
              </button>
            </div>
          </div>
        )}

        {!isMyTurn && current && current.type === 'player' && !hasAssisted && !hasActed && (
          <div className={`p-5 ${panel}`}>
            <div className="text-center mb-3 font-bold text-lg">
              Current turn: <span className="text-red-700">{current.name}</span>
            </div>
            <textarea
              className="w-full p-2 border-4 border-black text-sm mb-3"
              placeholder="How are you helping? (required)"
              value={helpText}
              onChange={e => setHelpText(e.target.value)}
            />
            <button
              onClick={() => {
                const latest = actions.filter(a => a.player_name === current.name).pop()
                if (latest) {
                  assist(latest.id)
                } else {
                  alert('Wait until they submit an action, then you can assist.')
                }
              }}
              className="w-full bg-purple-500 hover:bg-purple-400 text-white py-3 border-4 border-black font-bold text-xl"
              style={{ fontFamily: 'Bangers, cursive' }}
            >
              ASSIST {current.name.toUpperCase()}
            </button>
          </div>
        )}

        {/* Actions Log */}
        <div className={`p-4 ${panel}`}>
          <h2 className="text-2xl font-bold mb-3" style={{ fontFamily: 'Bangers, cursive' }}>Actions this Round</h2>
          {actions.length === 0 && (
            <p className="text-gray-600">No actions yet.</p>
          )}
          {actions.map(action => {
            const actionAssists = assists.filter(a => a.action_id === action.id)
            return (
              <div key={action.id} className="mb-3 p-3 border-4 border-black bg-gray-100">
                <div className="font-bold text-lg" style={{ fontFamily: 'Bangers, cursive' }}>{action.player_name}</div>
                <div className="mt-1">{action.action_text}</div>
                {actionAssists.length > 0 && (
                  <div className="mt-2 text-sm font-bold text-green-800 space-y-1">
                    {actionAssists.map(a => (
                      <div key={a.id}>→ {a.helper_name}: {a.help_description}</div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
