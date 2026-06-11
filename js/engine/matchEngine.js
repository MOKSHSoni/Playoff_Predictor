export class MatchEngine {
  applyResult(match, result) {
    if (!match) {
      throw new Error('Match is required');
    }

    match.result = result.text || result;
    match.winner = result.winner || this.resolveWinner(match, result);
    match.status = 'completed';
    match.details = result.details || match.details || {};
    return match;
  }

  resolveWinner(match, result) {
    if (result.winner) {
      return result.winner;
    }
    if (result.text && result.text.toLowerCase().includes(match.team1.toLowerCase())) {
      return match.team1;
    }
    if (result.text && result.text.toLowerCase().includes(match.team2.toLowerCase())) {
      return match.team2;
    }
    return null;
  }
}
