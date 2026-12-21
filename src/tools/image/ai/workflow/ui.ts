import { useEffect, useState } from 'react'
import type { PortType, WorkflowNode } from './graph'
import { type NodeGroup, nodeTypes } from './nodes'

/** Card layout: ports sit at fixed heights, so wires can be drawn without measuring. */
export const HEADER_H = 40
export const ROW_H = 28

export function inputPoint(node: WorkflowNode, port: string) {
  const type = nodeTypes[node.type]
  const i = Math.max(
    0,
    type.inputs.findIndex((p) => p.key === port),
  )
  return { x: node.x, y: node.y + HEADER_H + ROW_H / 2 + i * ROW_H }
}

export function outputPoint(node: WorkflowNode, port: string) {
  const type = nodeTypes[node.type]
  const i = Math.max(
    0,
    type.outputs.findIndex((p) => p.key === port),
  )
  return { x: node.x + type.width, y: node.y + HEADER_H + ROW_H / 2 + i * ROW_H }
}

/** A wire's curve from an output to an input. */
export function wirePath(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = Math.max(50, Math.abs(b.x - a.x) / 2)
  return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`
}

/** Port colours: hue plus the port's name on the card, so colour is never the only cue. */
export const portColor: Record<PortType, string> = {
  Image: '#38bdf8',
  Images: '#818cf8',
  Text: '#facc15',
  Recipe: '#e879f9',
  Size: '#34d399',
  Camera: '#fb7185',
  Pose: '#f97316',
  Expression: '#2dd4bf',
}

export const groupColor: Record<NodeGroup, string> = {
  input: '#38bdf8',
  tool: '#e879f9',
  render: '#a78bfa',
  setting: '#34d399',
  output: '#818cf8',
  utility: '#94a3b8',
}

/** An object URL for a Blob, released when the Blob changes or the component goes. */
export function useObjectUrl(blob: Blob | undefined): string | undefined {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!blob) {
      setUrl(undefined)
      return
    }
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return url
}
