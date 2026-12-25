import { netlifySchedule } from '../../src/web/netlify.ts';

export default netlifySchedule;

export const config = { schedule: '0 5 * * *' };
