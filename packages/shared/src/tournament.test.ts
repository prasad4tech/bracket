import {
  matches,
  teamMetaMap,
  matchesByPhase,
  resolveKnockoutRef,
} from './tournament';

describe('Tournament data loader', () => {
  test('loads 104 matches with sequential matchIds', () => {
    expect(matches).toHaveLength(104);
    expect(matches[0].matchId).toBe(1);
    expect(matches[103].matchId).toBe(104);
    // Verify all IDs are sequential
    matches.forEach((m, i) => {
      expect(m.matchId).toBe(i + 1);
    });
  });

  test('loads 48 teams in metadata map', () => {
    expect(teamMetaMap.size).toBe(48);
  });

  test('team metadata has required fields', () => {
    const brazil = teamMetaMap.get('Brazil');
    expect(brazil).toBeDefined();
    expect(brazil!.fifaCode).toBe('BRA');
    expect(brazil!.group).toBe('C');
    expect(brazil!.flagIcon).toBeTruthy();
    expect(brazil!.confed).toBe('CONMEBOL');
  });

  test('team metadata handles name_normalised', () => {
    const usa = teamMetaMap.get('USA');
    expect(usa).toBeDefined();
    expect(usa!.nameNormalised).toBe('United States');
  });

  test('organizes matches into correct phase counts', () => {
    expect(matchesByPhase['Group Stage']).toHaveLength(72);
    expect(matchesByPhase['Round of 32']).toHaveLength(16);
    expect(matchesByPhase['Round of 16']).toHaveLength(8);
    expect(matchesByPhase['Quarter-finals']).toHaveLength(4);
    expect(matchesByPhase['Semi-finals']).toHaveLength(2);
    expect(matchesByPhase['Third Place']).toHaveLength(1);
    expect(matchesByPhase['Final']).toHaveLength(1);
  });

  test('group stage matches have group field', () => {
    const groupMatch = matches[0];
    expect(groupMatch.phase).toBe('Group Stage');
    expect(groupMatch.group).toBeDefined();
  });

  test('knockout matches do not have group field', () => {
    const knockoutMatch = matches[72]; // matchId 73, first R32
    expect(knockoutMatch.phase).toBe('Round of 32');
    expect(knockoutMatch.group).toBeUndefined();
  });

  describe('resolveKnockoutRef', () => {
    test('parses group position codes', () => {
      const ref = resolveKnockoutRef('1A');
      expect(ref.type).toBe('group_position');
      expect(ref.position).toBe(1);
      expect(ref.group).toBe('A');

      const ref2 = resolveKnockoutRef('2L');
      expect(ref2.type).toBe('group_position');
      expect(ref2.position).toBe(2);
      expect(ref2.group).toBe('L');
    });

    test('parses match winner codes', () => {
      const ref = resolveKnockoutRef('W74');
      expect(ref.type).toBe('match_winner');
      expect(ref.matchId).toBe(74);
    });

    test('parses match loser codes', () => {
      const ref = resolveKnockoutRef('L101');
      expect(ref.type).toBe('match_loser');
      expect(ref.matchId).toBe(101);
    });

    test('parses best 3rd place codes', () => {
      const ref = resolveKnockoutRef('3A/B/C/D/F');
      expect(ref.type).toBe('best_third');
      expect(ref.groups).toEqual(['A', 'B', 'C', 'D', 'F']);
    });

    test('falls back to team_name for literal names', () => {
      const ref = resolveKnockoutRef('Brazil');
      expect(ref.type).toBe('team_name');
      expect(ref.raw).toBe('Brazil');
    });
  });
});
