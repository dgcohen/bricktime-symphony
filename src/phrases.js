// WHAT THE GAME SAYS TO YOU. Add, change or remove lines as you like.

// Kind words, where a level's name would go: one for each of the 12 levels. Up to 16
// letters fit beside the score on a phone.
export const PHRASES = [
  'Keep going', 'Keep on bouncing', 'Nice and easy', 'Stay loose', 'Find your rhythm', 'On a roll',
  'Feel the breeze', 'Eyes on the ball', "Don't look down", 'Almost musical', 'One more brick', 'Take a bow',
];
export const phraseFor = (level) => PHRASES[level % PHRASES.length];

// Unkind words, any of them, when you break your stack. Up to 20 letters stay readable.
export const TAUNTS = [
  'Sorry sucker', 'Keep dreaming', 'Tough break', 'Nice try, champ', 'Yikes', 'Was that on purpose?',
  'Butterfingers', 'So close, so bad', 'My cat plays better', 'Embarrassing', 'Try using your eyes', 'Bless your heart',
  'Oh, honey, no', 'Wrong one, genius', 'Smooth move', 'You had one job', 'Not your day', 'Back to zero, hero',
  'Pathetic', 'Who taught you that?', 'Boo hoo', 'Bold strategy', 'Amateur hour', 'Read the room',
  'That was painful', 'Thanks for nothing', 'Skill issue', 'Weak sauce', 'Clown shoes', 'Hopeless',
  'Grandma did better', 'And you were so sure', 'Stick to checkers', 'Loser says what?', 'Total whiff', 'Nobody saw that',
  'Everybody saw that', 'Bye bye, stack', 'Wow. Just wow.', 'You call that aim?', 'Cry about it', 'Zero stars',
];

/** One at random, but never the same twice in a row. */
let last;
export function taunt(random = Math.random) {
  const fresh = TAUNTS.filter((line) => line !== last);
  last = fresh[Math.floor(random() * fresh.length)];
  return last;
}
