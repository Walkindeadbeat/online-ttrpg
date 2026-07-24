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

export default function GMPage() {
  const [password, setPassword] = useState('')
  const [authenticated, setAuthenticated] = useState(false)
  const [game, setGame] = useState<any>(null)
  const [actions, setActions] = useState<any[]>([])
  const [assists, setAssists] = useState<any[]>([])
  const [enemyName, setEnemyName] = useState('')
  const [gmNotes, setGmNotes] = useState('')
  const [copyText, setCopyText] = useState('')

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

  const initiative: Participant[] = game?.initiative || []

  const addEnemy = async () => {
    if (!enemyName.trim()) return
    const roll = Math.floor(Math.random() * 6) + 1 + Math.floor(Math.random() * 6) + 1
    const updated = [...initiative, {
      id: crypto.randomUUID(),
      name: enemyName.trim(),
      type: 'enemy' as const,
      roll,
      has_acted: false,
      has_assisted: false
    }]
    await supabase.from('game_state').update({ initiative: updated }).eq('id', 1)
    setEnemyName('')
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
    if (gmNotes) {
      text += `GM Notes: ${gmNotes}\n`
    }
    setCopyText(text)
    navigator.clipboard.writeText(text)
    alert('Copied to clipboard!')
  }

  // ===== LOGIN SCREEN =====
  if (!authenticated) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-gray-900 rounded-xl p-8 border border-gray-800">
          <h1 className="text-2xl font-bold mb-6 text-center">GM Login</h1>
          <input
            type="password"
            className="w-full p-3 rounded-lg bg-gray-800 border border-gray-600 text-white placeholder-gray-400 mb-4 focus:outline-none focus:border-blue-500"
            placeholder="Password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && login()}
          />
          <button
            onClick={login}
            className="w-full bg-blue-600 hover:bg-blue-500 py-3 rounded-lg font-medium transition"
          >
            Enter
          </button>
        </div>
      </div>
    )
  }

  // ===== GM DASHBOARD =====
  return (
    <div className="min-h-screen bg-gray-950 text-white p-4 md:p-6">
      <div className="max-w-3xl mx-auto space-y-6">

        <h1 className="text-2xl font-bold">GM Control Panel</h1>

        {/* Initiative Section */}
        <div className="bg-gray-900 rounded-xl p-5 border border-gray-800">
          <h2 className="font-bold mb-4 text-gray-300">Initiative</h2>

          <div className="flex gap-2 mb-4">
            <input
              className="flex-1 p-3 rounded-lg bg-gray-800 border border-gray-600 text-white placeholder-gray-400 focus:outline-none focus:border-red-500"
              placeholder="Enemy name"
              value={enemyName}
              onChange={e => setEnemyName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addEnemy()}
            />
            <button
              onClick={addEnemy}
              className="bg-red-600 hover:bg-red-500 px-5 py-3 rounded-lg font-medium transition"
            >
              Add Enemy
            </button>
          </div>

          <div className="space-y-1 mb-5">
            {initiative.length === 0 && (
              <p className="text-gray-500 text-sm">No participants yet.</p>
            )}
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

          <div className="flex flex-wrap gap-3">
            <button
              onClick={sortByRolls}
              className="bg-indigo-600 hover:bg-indigo-500 px-4 py-2 rounded-lg transition"
            >
              Sort by Rolls
            </button>
            <button
              onClick={nextTurn}
              className="bg-green-600 hover:bg-green-500 px-4 py-2 rounded-lg transition"
            >
              Next Turn
            </button>
            <button
              onClick={newRound}
              className="bg-purple-600 hover:bg-purple-500 px-4 py-2 rounded-lg transition"
            >
              New Round
            </button>
          </div>
        </div>

        {/* GM Notes */}
        <div className="bg-gray-900 rounded-xl p-5 border border-gray-800">
          <h2 className="font-bold mb-3 text-gray-300">GM Notes (for Grok)</h2>
          <textarea
            className="w-full p-3 rounded-lg bg-gray-800 border border-gray-600 text-white placeholder-gray-400 h-28 mb-3 focus:outline-none focus:border-blue-500"
            value={gmNotes}
            onChange={e => setGmNotes(e.target.value)}
            placeholder="Extra context, scene details, reminders..."
          />
          <button
            onClick={saveNotes}
            className="bg-gray-700 hover:bg-gray-600 px-4 py-2 rounded-lg transition"
          >
            Save Notes
          </button>
        </div>

        {/* Actions */}
        <div className="bg-gray-900 rounded-xl p-5 border border-gray-800">
          <div className="flex justify-between items-center mb-4">
            <h2 className="font-bold text-gray-300">Actions this Round</h2>
            <button
              onClick={generateCopy}
              className="bg-yellow-600 hover:bg-yellow-500 px-4 py-2 rounded-lg font-medium transition"
            >
              Copy for Grok
            </button>
          </div>

          {actions.length === 0 ? (
            <p className="text-gray-500 text-sm">No actions yet.</p>
          ) : (
            <div className="space-y-3">
              {actions.map((a, i) => {
                const related = assists.filter(as => as.action_id === a.id)
                return (
                  <div key={a.id} className="bg-gray-800 rounded-lg p-4">
                    <div className="font-medium text-yellow-300">
                      {i + 1}. {a.player_name}
                    </div>
                    <div className="mt-1 text-gray-200">{a.action_text}</div>
                    {related.map(as => (
                      <div key={as.id} className="text-sm text-green-400 mt-2">
                        → {as.helper_name}: {as.help_description}
                      </div>
                    ))}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {copyText && (
          <pre className="p-4 bg-black rounded-xl text-sm whitespace-pre-wrap border border-gray-800">
            {copyText}
          </pre>
        )}
      </div>
    </div>
  )
}
