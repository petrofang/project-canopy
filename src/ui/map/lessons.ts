/**
 * What the map teaches, for the field book. Each lesson can be tried on this land with this map. How to work a
 * compass is told elsewhere; these are about reading ground and paper.
 */
export interface MapLesson {
  id: string;
  title: string;
  body: string;
  /** Something to go and do. */
  tryIt: string;
  sources: string[];
}

const ROUTE = 'https://www.mountaineering.scot/safety-and-skills/essential-skills/navigation/planning-and-following-a-route';
const BASICS = 'https://www.mountaineering.scot/safety-and-skills/essential-skills/navigation/the-map-and-how-to-use-it';
const ASTRAY = 'https://www.mountaineering.scot/safety-and-skills/essential-skills/navigation/when-navigation-goes-wrong';
const CONTOURS = 'https://en.wikipedia.org/wiki/Contour_line';
const RESECTION = 'https://en.wikipedia.org/wiki/Position_resection_and_intersection';
const BLAZES = 'https://en.wikipedia.org/wiki/Trail_blazing';

export const MAP_LESSONS: readonly MapLesson[] = [
  {
    id: 'contours',
    title: 'The brown lines are the hill',
    body: 'Walk along a contour line and you go neither up nor down. Every point on it is the same height above the sea. Where the lines crowd together the ground is steep, and where they spread out it is gentle. Rings inside rings are a hilltop. The figures are printed with their tops uphill, so if you can read one the right way up, you are looking at higher ground.',
    tryIt: 'Find the closest-packed lines on the west side of the valley, then go and stand under them.',
    sources: ['https://www.usgs.gov/faqs/what-topographic-map', BASICS, CONTOURS],
  },
  {
    id: 'vees',
    title: 'The V points upstream',
    body: 'Water cuts down into a hill, so each contour has to bend back up the valley before it can cross the stream. On paper that makes a V with its point aimed upstream. A rounded bulge the other way, pointing downhill with no water in it, is a spur. Once you see this, you can tell which way a brook runs without finding it.',
    tryIt: 'Follow the brook with your finger above the falls and look at the shape of each line it crosses. Then walk up and check.',
    sources: [CONTOURS],
  },
  {
    id: 'orienting',
    title: 'Turn the map, not your head',
    body: 'A map is easiest to read when it lies the same way as the land. Turn the sheet until the brook on the paper runs the way the brook in front of you runs, or until north on the map faces north. Now left is left, and the hill on your right is on the right side of the page. The lettering may be upside down. That does not matter.',
    tryIt: 'Stand on the footbridge, open the map, and turn it until the brook and the falls line up with the real ones.',
    sources: [ROUTE],
  },
  {
    id: 'handrails',
    title: 'Something to hold on to',
    body: 'A brook, a wall, a ridge or the edge of a field can lead you like a handrail on a stair. Keep it beside you and you need hardly look at the map. It is often quicker to walk a little further along a good handrail than to go straight through the trees and wonder.',
    tryIt: 'Reach the hemlocks above the falls with the brook as your handrail the whole way.',
    sources: [ROUTE],
  },
  {
    id: 'catching',
    title: 'Know when you have gone too far',
    body: 'Before you leave, pick something beyond your goal that you could not cross without noticing: water, a road, the ground starting to fall away. That is your catching feature. If you meet it, you have overshot, and you know roughly where you are again. In this valley the brook runs from top to bottom, so it will catch you from either side.',
    tryIt: 'Head for a place with no path to it. Say aloud, before you start, what will tell you that you have missed.',
    sources: [ROUTE, ASTRAY],
  },
  {
    id: 'aiming_off',
    title: 'Miss on purpose',
    body: 'If you aim straight for a bridge and strike the brook where there is no bridge, you cannot tell whether to turn left or right. So aim well to one side. When you reach the water you know which way to turn.',
    tryIt: 'Come down to the footbridge from the western slope. Aim for the brook a good way below it, then turn upstream.',
    sources: [ROUTE],
  },
  {
    id: 'pacing',
    title: 'Counting your steps',
    body: 'Count each time the same foot comes down. That is one pace, and it is steady enough to measure with. Many walkers take about sixty to a hundred metres. Yours will be your own, and it changes on hills and rough ground, so test it between two points you are sure of. Here, on the flat, it is about eighty.',
    tryIt: 'A sign gives the distance to the next one. Count your paces between them and see how close you come.',
    sources: [ROUTE, 'https://en.wikipedia.org/wiki/Pace_count_beads'],
  },
  {
    id: 'resection',
    title: 'Two lines and where they cross',
    body: 'Take the bearing of something you can see and can also find on the map. You must be somewhere on the line running back from it. Do the same with a second landmark and you are where the lines cross. The best pair stand at right angles to you. A third line almost never passes through the same point. It leaves a small triangle, and the size of that triangle is an honest measure of how carefully you worked.',
    tryIt: 'From open ground, sight the summit and one other thing you know. Draw both lines, then set down your pin and see how well you did.',
    sources: [RESECTION, ASTRAY],
  },
  {
    id: 'one_line',
    title: 'One line can be enough',
    body: 'If you are already on something long and thin that the map shows, such as a path, a brook or a wall, you need only one bearing. You are where the line crosses it.',
    tryIt: 'Somewhere on the summit path, sight a single landmark and find your place with it.',
    sources: [ASTRAY],
  },
  {
    id: 'blazes',
    title: 'Paint and piled stones',
    body: 'A painted mark on a tree says that you are still on the path. Two marks, one above the other, say look out: the path turns here. If the upper one is set to one side, that is often the way it goes. Above the last trees there is nothing to paint, so people pile stones instead. Do not add to them or build new ones, since a cairn in the wrong place can lead someone astray.',
    tryIt: 'Walk from one blaze until you can see the next before you go on. If you cannot find it, go back to the last.',
    sources: [BLAZES],
  },
  {
    id: 'astray',
    title: 'When the ground and the map disagree',
    body: 'Stop walking. Most people who are lost were only a little mistaken at first and kept going. Think back to the last place you were certain of, how long ago that was, and what you have crossed since. Feel which way the slope under you faces, and look for a slope on the map that faces the same way. If none of it fits, go back to the place you were sure of.',
    tryIt: 'Next time you are unsure, pin the map before you do anything else. Your guess is worth more written down.',
    sources: [ASTRAY],
  },
];
