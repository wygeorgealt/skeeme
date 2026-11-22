import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dailyBrightnessMessage,
  dashboardMascotMode,
  normalizeDailyBrightnessSnapshot,
  orderedDailyBrightnessCategories,
  shouldCelebrateDailyBrightness,
  skeemyGlowWhisper,
} from './dailyBrightnessModel.ts';

test('daily progress presents each value from zero through three', () => {
  const categories = ['notes', 'quizzes', 'flashcards'];
  const messages = [
    'A little progress in three ways makes a bright study day.',
    'Nice start. Choose another way to keep learning today.',
    'One more activity and today’s study mix is complete.',
    'Your daily mix is complete. You showed up for yourself today.',
  ];
  for (let count = 0; count <= 3; count += 1) {
    const state = normalizeDailyBrightnessSnapshot({
      activity_date: '2026-11-19',
      timezone: 'UTC',
      completed_categories: categories.slice(0, count),
      completed_count: 99,
      goal: 3,
      next_reset_at: '2026-11-20T00:00:00Z',
    });
    assert.equal(state.completed_count, count);
    assert.equal(dailyBrightnessMessage(count), messages[count]);
  }
});

test('dashboard mascot mode maps 0-1 to idle, 2 to encourages, and 3 to celebrates', () => {
  assert.equal(dashboardMascotMode(0, 'idle'), 'idle');
  assert.equal(dashboardMascotMode(1, 'reading'), 'idle');
  assert.equal(dashboardMascotMode(1, 'encourages'), 'idle');
  assert.equal(dashboardMascotMode(2, 'idle'), 'encourages');
  assert.equal(dashboardMascotMode(3, 'idle'), 'celebrates');
  assert.equal(dashboardMascotMode(3, 'encourages'), 'celebrates');
});

test('orderedDailyBrightnessCategories places completed activities first in order', () => {
  assert.deepEqual(orderedDailyBrightnessCategories([]), ['notes', 'quizzes', 'flashcards']);
  assert.deepEqual(orderedDailyBrightnessCategories(['quizzes']), ['quizzes', 'notes', 'flashcards']);
  assert.deepEqual(orderedDailyBrightnessCategories(['flashcards', 'quizzes']), [
    'flashcards',
    'quizzes',
    'notes',
  ]);
});

test('only a newly recorded third category requests celebration', () => {
  assert.equal(shouldCelebrateDailyBrightness({ daily_brightness: { newly_completed: true, should_celebrate: true, completed_count: 3 } }), true);
  assert.equal(shouldCelebrateDailyBrightness({ daily_brightness: { newly_completed: false, should_celebrate: false, completed_count: 3 } }), false);
  assert.equal(shouldCelebrateDailyBrightness({ daily_brightness: { newly_completed: true, should_celebrate: false, completed_count: 2 } }), false);
});

test('repeated category values cannot increase displayed progress', () => {
  const state = normalizeDailyBrightnessSnapshot({
    activity_date: '2026-11-19',
    timezone: 'UTC',
    completed_categories: ['notes', 'notes', 'quizzes'],
    completed_count: 3,
    goal: 3,
    next_reset_at: '2026-11-20T00:00:00Z',
  });
  assert.deepEqual(state.completed_categories, ['notes', 'quizzes']);
  assert.equal(state.completed_count, 2);
});

test('skeemyGlowWhisper adapts to progress count and optional student name', () => {
  assert.equal(
    skeemyGlowWhisper(0, 'George'),
    'My filament’s dim — spark one activity to light me up, George.',
  );
  assert.equal(
    skeemyGlowWhisper(0),
    'My filament’s dim — spark one activity to light me up.',
  );
  assert.equal(
    skeemyGlowWhisper(1, 'George'),
    'That’s the spark! Two more for full brightness.',
  );
  assert.equal(
    skeemyGlowWhisper(2),
    'Almost at full wattage — one last activity!',
  );
  assert.equal(
    skeemyGlowWhisper(3),
    'Full glow unlocked! You owned today’s study session.',
  );
});
