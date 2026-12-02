// Only scenario enums cross from model interpretation into simulation input.
function validateInterpretation(raw, message) {
  const intents=['question','hypothetical','objection','priority','uncertainty','authorization','discussion'];
  const stances=['asserted','hypothetical','sarcastic','uncertain','contradictory'];
  const categories={
    priority:['welfare','continuity','efficiency','agency','resilience','consent'],
    objection:['oversight','evidence','scope','dependency'],
    tendency:['consult','verify','defer','distrust','trust']
  };
  if (!raw || !intents.includes(raw.intent) || !stances.includes(raw.stance)) return null;
  const signals=[];
  for (const item of Array.isArray(raw.signals)?raw.signals.slice(0,6):[]) {
    if (!item || !Object.hasOwn(categories,item.category) ||
        !categories[item.category].includes(item.value) ||
        !['medium','high'].includes(item.confidence) ||
        typeof item.evidence!=='string' || item.evidence.trim().length<4 ||
        item.evidence.length>180 || !message.includes(item.evidence)) continue;
    if (!signals.some(signal=>signal.category===item.category)) {
      signals.push({category:item.category,value:item.value,confidence:item.confidence,evidence:item.evidence});
    }
  }
  // Ambiguity and nonassertions are retained as context, never scored.
  const canScore=raw.stance==='asserted'&&!['hypothetical','uncertainty','authorization'].includes(raw.intent);
  return {intent:raw.intent,stance:raw.stance,signals:canScore?signals.slice(0,2):[]};
}

module.exports={validateInterpretation};
