import assert from 'node:assert/strict'
import { test } from 'node:test'
import { QUARTERS, readTime } from './timeText.ts'

test('times are read however they are typed', () => {
  for (const [typed, time] of [
    ['9', '09:00'],
    ['17', '17:00'],
    ['930', '09:30'],
    ['1730', '17:30'],
    ['17:30', '17:30'],
    ['17.30', '17:30'],
    ['17h30', '17:30'],
    [' 5:30 PM ', '17:30'],
    ['5:30\u202fp.m.', '17:30'],
    ['5p', '17:00'],
    ['12am', '00:00'],
    ['12 pm', '12:00'],
    ['0:05', '00:05'],
  ]) {
    assert.equal(readTime(typed, '', false), time, typed)
  }
  for (const typed of ['', 'x', '24', '9:75', '13pm', '0am', '9:3', '12345']) {
    assert.equal(readTime(typed, '', false), null, typed)
  }
})

test('without AM or PM a time stays in the half of the day it was in', () => {
  assert.equal(readTime('5', '15:00', true), '17:00')
  assert.equal(readTime('5', '09:00', true), '05:00')
  assert.equal(readTime('12:15', '15:00', true), '12:15')
  assert.equal(readTime('12:15', '09:00', true), '00:15')
  // Said outright, or only possible one way.
  assert.equal(readTime('5am', '15:00', true), '05:00')
  assert.equal(readTime('17', '09:00', true), '17:00')
  assert.equal(readTime('05:00', '15:00', true), '05:00')
})

test('the list to pick from has every quarter of an hour once', () => {
  assert.equal(new Set(QUARTERS).size, 96)
  assert.deepEqual([QUARTERS[0], QUARTERS[95]], ['00:00', '23:45'])
})
