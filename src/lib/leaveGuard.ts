/**
 * Lets a navigation started by a tool itself go through without the "leave
 * this page?" question: handing a result to another tool is what the user
 * asked for, and the result travels with them.
 */
let allowUntil = 0

/** Call right before navigate() when the user chose to go elsewhere with their work. */
export function allowLeave() {
  allowUntil = Date.now() + 1000
}

export function leaveAllowed() {
  return Date.now() < allowUntil
}
