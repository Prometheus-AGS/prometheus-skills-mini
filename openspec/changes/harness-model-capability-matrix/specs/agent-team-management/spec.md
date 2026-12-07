## ADDED Requirements

### Requirement: Purpose-specific independent model routing

Model selection SHALL preserve layered policy eligibility and rank eligible models for implement, boundary-verify, close-out and review by measured performance when available. When the maker is known, a checker SHALL use a different known family if the eligible catalog contains one. The operator SHALL see whether family separation was possible.

#### Scenario: Eligible independent checker

- **WHEN** a checker and maker share a family and another policy-eligible candidate has a known different family
- **THEN** the selector chooses a different-family checker and reports the family relationship

#### Scenario: Policy admits one family

- **WHEN** an explicit model or capability constraint permits only the maker's family
- **THEN** selection preserves the policy and reports the limitation instead of claiming family separation
