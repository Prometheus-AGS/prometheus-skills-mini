Feature: Show an order's fulfillment status
  Scenario: A fulfilled order is visible to the customer
    Given the customer has an order with a fulfillment receipt
    When the customer requests the order status
    Then the status is fulfilled
