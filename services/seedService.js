'use strict';

const Specialty = require('../models/Specialty');

const SEED_SPECIALTIES = [
  { slug: 'general-medicine', name: 'General Medicine', category: 'Medical',
    description: 'Adult internal medicine, undifferentiated presentations, chronic disease.' },
  { slug: 'general-surgery', name: 'General Surgery', category: 'Surgical',
    description: 'Acute abdomen, perioperative care, wound management.' },
  { slug: 'cardiology', name: 'Cardiology', category: 'Medical',
    description: 'Chest pain, heart failure, arrhythmias, hypertension.' },
  { slug: 'neurology', name: 'Neurology', category: 'Medical',
    description: 'Headache, stroke, seizures, movement disorders, neurology exam.' },
  { slug: 'respiratory-medicine', name: 'Respiratory Medicine', category: 'Medical',
    description: 'Asthma, COPD, pneumonia, breathlessness, TB.' },
  { slug: 'gastroenterology', name: 'Gastroenterology', category: 'Medical',
    description: 'GI bleeding, liver disease, bowel habit change, malabsorption.' },
  { slug: 'endocrinology', name: 'Endocrinology', category: 'Medical',
    description: 'Diabetes, thyroid disease, adrenal disorders, obesity.' },
  { slug: 'psychiatry', name: 'Psychiatry', category: 'Mental Health',
    description: 'Depression, psychosis, risk assessment, mental state exam.' },
  { slug: 'paediatrics', name: 'Paediatrics', category: 'Paediatric',
    description: 'Febrile child, failure to thrive, developmental delay.' },
  { slug: 'obstetrics-gynaecology', name: 'Obstetrics & Gynaecology', category: "Women's Health",
    description: 'Antenatal care, labour, gynaecological presentations, bleeding.' },
  { slug: 'orthopaedics', name: 'Orthopaedics', category: 'Surgical',
    description: 'Fractures, joint examination, trauma, musculoskeletal pain.' },
  { slug: 'emergency-medicine', name: 'Emergency Medicine', category: 'Emergency',
    description: 'ABCDE, trauma, sepsis, time-critical presentations.' },
  { slug: 'anaesthesiology', name: 'Anaesthesiology', category: 'Surgical',
    description: 'Pre-operative assessment, airway, pain management.' },
  { slug: 'ophthalmology', name: 'Ophthalmology', category: 'Specialty',
    description: 'Red eye, visual loss, fundoscopy, ocular trauma.' },
  { slug: 'ent', name: 'ENT', category: 'Specialty',
    description: 'Ear, nose, throat — hearing loss, sore throat, epistaxis.' },
  { slug: 'dermatology', name: 'Dermatology', category: 'Specialty',
    description: 'Rashes, skin lesions, chronic skin disease, skin cancer.' },
  { slug: 'rheumatology', name: 'Rheumatology', category: 'Medical',
    description: 'Joint pain, autoimmune disease, connective tissue disorders.' },
  { slug: 'nephrology', name: 'Nephrology', category: 'Medical',
    description: 'AKI, CKD, electrolytes, dialysis, glomerular disease.' },
  { slug: 'urology', name: 'Urology', category: 'Surgical',
    description: 'Haematuria, urinary retention, stones, prostate disease.' },
  { slug: 'oncology', name: 'Oncology', category: 'Medical',
    description: 'Cancer diagnosis, staging, treatment discussions, palliative care.' },
  { slug: 'nursing-clinical-skills', name: 'Nursing Clinical Skills', category: 'Nursing',
    description: 'Vital signs, injections, wound care, medication safety, handover.' },
  { slug: 'communication-ethics', name: 'Communication & Ethics', category: 'Cross-Cutting',
    description: 'Breaking bad news, consent, capacity, conflict resolution.' }
];

async function seedSpecialties() {
  const existing = await Specialty.estimatedDocumentCount();
  if (existing >= SEED_SPECIALTIES.length) {
    console.log('[Seed] Specialties already seeded (' + existing + ' present).');
    return { inserted: 0, total: existing };
  }

  const ops = SEED_SPECIALTIES.map((s) => ({
    updateOne: {
      filter: { slug: s.slug },
      update: { $setOnInsert: s },
      upsert: true
    }
  }));

  const result = await Specialty.bulkWrite(ops, { ordered: false });
  const total = await Specialty.estimatedDocumentCount();
  console.log('[Seed] Specialties seeded — inserted ' + result.upsertedCount + ', total ' + total + '.');
  return { inserted: result.upsertedCount, total };
}

module.exports = { seedSpecialties, SEED_SPECIALTIES };
