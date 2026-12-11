import {
  campaignStageCodes,
  CANDIDATE_LIST_STAGE_LABEL_KEYS,
  ORDERED_WORKFLOW_STAGE_CODES,
  SELECTABLE_STAGE_CODES,
  sortByWorkflowStageOrder,
  workflowStageLabelKey,
} from './workflowStageLabels';

describe('workflow stage labels', () => {
  it('lists every stage a candidate can be at, each exactly once and each with a label', () => {
    expect(ORDERED_WORKFLOW_STAGE_CODES).toHaveLength(29);
    expect(new Set(ORDERED_WORKFLOW_STAGE_CODES).size).toBe(29);
    const withoutLabel = ORDERED_WORKFLOW_STAGE_CODES.filter((code) => !CANDIDATE_LIST_STAGE_LABEL_KEYS[code]);
    expect(withoutLabel).toEqual([]);
    // Labels kept only for older data: a legacy stage and the retired Campaign Nomination.
    const extra = Object.keys(CANDIDATE_LIST_STAGE_LABEL_KEYS).filter((code) => !(ORDERED_WORKFLOW_STAGE_CODES as readonly string[]).includes(code));
    expect(extra.sort()).toEqual(['campaign_nomination', 'protected_ready_to_fly']);
  });

  it('never offers the retired Campaign Nomination stage as a filter', () => {
    expect(SELECTABLE_STAGE_CODES).not.toContain('campaign_nomination');
    expect(SELECTABLE_STAGE_CODES).toContain('verified');
  });

  it('keeps the journey order, from registration to mobilization', () => {
    expect(ORDERED_WORKFLOW_STAGE_CODES[0]).toBe('registered');
    expect(ORDERED_WORKFLOW_STAGE_CODES.at(-1)).toBe('mobilized');
    expect(ORDERED_WORKFLOW_STAGE_CODES.indexOf('medical_completed')).toBeLessThan(ORDERED_WORKFLOW_STAGE_CODES.indexOf('visa_issued_or_rejected'));
  });

  it('finds a label key for a known code and none for an unknown one', () => {
    expect(workflowStageLabelKey('medical_completed')).toBe('adminListStageMedicalCompleted');
    expect(workflowStageLabelKey('not_a_stage')).toBeUndefined();
  });

  it('sorts items into journey order, unknown codes last, without changing the input', () => {
    const input = [{ code: 'mobilized' }, { code: 'weird' }, { code: 'registered' }, { code: 'verified' }];

    const sorted = sortByWorkflowStageOrder(input, (item) => item.code);

    expect(sorted.map((item) => item.code)).toEqual(['registered', 'verified', 'mobilized', 'weird']);
    expect(input[0].code).toBe('mobilized');
  });
});

describe('campaignStageCodes', () => {
  it("offers only the campaign's country stages, in journey order, without unknown or retired codes", () => {
    const campaign = { stageCodes: ['verified', 'registered', 'qvc_appointment_booked', 'campaign_nomination', 'no_such_stage'] };
    expect(campaignStageCodes(campaign)).toEqual(['registered', 'verified', 'qvc_appointment_booked']);
  });

  it('offers every current stage under all campaigns or a campaign with no country', () => {
    expect(campaignStageCodes(null)).toEqual(ORDERED_WORKFLOW_STAGE_CODES.filter((code) => code !== 'campaign_nomination'));
    expect(campaignStageCodes({})).toEqual(campaignStageCodes(undefined));
  });

  it('keeps a stage already picked even when the campaign does not use it', () => {
    expect(campaignStageCodes({ stageCodes: ['registered', 'verified'] }, 'gamca_medical_pending')).toEqual([
      'registered',
      'verified',
      'gamca_medical_pending',
    ]);
  });
});
