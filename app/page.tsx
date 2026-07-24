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

  const initiative: Participant[] = game?.initiative || []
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
        has_assisted: false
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
    while (nextIndex < updated.length && (updated[nextIndex].has_acted || updated[nextIndex].has_assisted)) {
      nextIndex++
    }

    await supabase.from('game_state').update({
      initiative: updated,
      current_index: nextIndex >= updated.length ? 0 : nextIndex
    }).eq('id', 1)

    setActionText('')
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

  // ===== JOIN SCREEN =====
  if (!playerName) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-gray-900 rounded-xl p-8 shadow-lg border border-gray-800">
          <h1 className="text-2xl font-bold mb-6 text-center">Join Session</h1>
          <input
            className="w-full p-3 rounded-lg bg-gray-800 border border-gray-600 text-white placeholder-gray-400 mb-4 focus:outline-none focus:border-blue-500"
            placeholder="Character name"
            value={nameInput}
            onChange={e => setNameInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && join()}
          />
          <button
            onClick={join}
            className="w-full bg-blue-600 hover:bg-blue-500 py-3 rounded-lg font-medium transition"
          >
            Join
          </button>
        </div>
      </div>
    )
  }

  // ===== MAIN PLAYER VIEW =====
  return (
    <div className="min-h-screen bg-gray-950 text-white p-4 md:p-6">
      <div className="max-w-2xl mx-auto space-y-6">

        {/* Header */}
        <div className="flex justify-between items-start">
          <div>
            <div className="text-sm text-gray-400">Playing as</div>
            <div className="text-2xl font-bold">{playerName}</div>
          </div>
          <div className="text-right">
            <div className="text-sm text-gray-400">Round {game?.round_number || 1}</div>
            <div className="text-lg">
              Current:{' '}
              <span className={`font-bold ${isMyTurn ? 'text-green-400' : 'text-yellow-400'}`}>
                {current?.name || '—'}
              </span>
            </div>
          </div>
        </div>

        {/* Your Turn Banner */}
        {isMyTurn && !hasActed && (
          <div className="bg-green-900/40 border border-green-600 text-green-300 text-center py-3 rounded-lg font-medium">
            It is your turn!
          </div>
        )}

        {/* Initiative Order */}
        <div className="bg-gray-900 rounded-xl p-4 border border-gray-800">
          <h2 className="font-bold mb-3 text-gray-300">Initiative Order</h2>
          {initiative.length === 0 ? (
            <p className="text-gray-500 text-sm">No one has rolled yet.</p>
          ) : (
            <div className="space-y-1">
              {initiative.map((p, i) => (
                <div
                  key={p.id}
                  className={`flex justify-between items-center px-3 py-2 rounded-lg text-sm ${
                    i === game?.current_index
                      ? 'bg-yellow-500/20 text-yellow-300 font-bold'
                      : 'text-gray-300'
                  }`}
                >
                  <span>
                    {p.name}
                    {p.type === 'enemy' && (
                      <span className="ml-2 text-xs text-red-400">(Enemy)</span>
                    )}
                  </span>
                  <span className="font-mono">{p.roll ?? '—'}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Dice + Fate */}
        <div className="flex flex-wrap gap-3 items-center">
          <button
            onClick={roll2d6}
            className="bg-gray-800 hover:bg-gray-700 border border-gray-700 px-4 py-2 rounded-lg transition"
          >
            Roll 2d6
          </button>
          <button
            onClick={() => alert('Fate Token used! Grok will track it.')}
            className="bg-purple-700 hover:bg-purple-600 px-4 py-2 rounded-lg transition"
          >
            Use Fate Token
          </button>
          {diceResult && (
            <span className="text-green-400 font-mono text-lg">{diceResult}</span>
          )}
        </div>

        {/* Roll Initiative */}
        {!me?.roll && (
          <button
            onClick={rollInitiative}
            className="w-full bg-indigo-600 hover:bg-indigo-500 py-3 rounded-lg font-medium transition"
          >
            Roll Initiative (2d6)
          </button>
        )}

        {/* Action Input */}
        {isMyTurn && !hasActed && (
          <div className="bg-gray-900 rounded-xl p-5 border border-gray-800">
            <label className="block font-medium mb-2">Your Action</label>
            <textarea
              className="w-full p-3 rounded-lg bg-gray-800 border border-gray-600 text-white placeholder-gray-400 h-28 mb-3 focus:outline-none focus:border-green-500"
              value={actionText}
              onChange={e => setActionText(e.target.value)}
              placeholder="What do you do?"
            />
            <button
              onClick={submitAction}
              className="w-full bg-green-600 hover:bg-green-500 py-3 rounded-lg font-medium transition"
            >
              Submit Action
            </button>
          </div>
        )}

        {/* Actions + Assist */}
        <div>
          <h2 className="font-bold mb-3 text-gray-300">Actions this Round</h2>
          {actions.length === 0 && (
            <p className="text-gray-500 text-sm">No actions yet.</p>
          )}
          {actions.map(action => {
            const actionAssists = assists.filter(a => a.action_id === action.id)
            return (
              <div
                key={action.id}
                className="bg-gray-900 rounded-xl p-4 mb-3 border border-gray-800"
              >
                <div className="font-medium text-yellow-300">{action.player_name}</div>
                <div className="mt-1 text-gray-200">{action.action_text}</div>

                {actionAssists.length > 0 && (
                  <div className="mt-3 text-sm text-green-400 space-y-1">
                    {actionAssists.map(a => (
                      <div key={a.id}>
                        → <span className="font-medium">{a.helper_name}</span>: {a.help_description}
                      </div>
                    ))}
                  </div>
                )}

                {!hasAssisted && !hasActed && action.player_name !== playerName && (
                  <div className="mt-4 pt-3 border-t border-gray-800">
                    <textarea
                      className="w-full p-2 rounded-lg bg-gray-800 border border-gray-600 text-white placeholder-gray-400 text-sm mb-2 focus:outline-none focus:border-purple-500"
                      placeholder="How are you helping? (required)"
                      value={helpText}
                      onChange={e => setHelpText(e.target.value)}
                    />
                    <button
                      onClick={() => assist(action.id)}
                      className="bg-purple-600 hover:bg-purple-500 px-4 py-1.5 rounded-lg text-sm transition"
                    >
                      Assist {action.player_name}
                    </button>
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
