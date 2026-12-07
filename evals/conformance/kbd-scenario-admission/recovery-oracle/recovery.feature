@RECOVERY-001
Feature: Recover the prepared command sequence
  Scenario: The case starts after its recovered prerequisite
    Given the operator has admitted the checksum correction
    When the corrected case runs
    Then the first physical starts are prepare,case
    And reversing those starts is rejected
