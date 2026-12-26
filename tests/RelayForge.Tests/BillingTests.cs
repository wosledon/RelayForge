using RelayForge.Billing;

namespace RelayForge.Tests;

public sealed class BillingTests
{
    [Fact]
    public void CalculatesCachedTokenChargeFromPriceSnapshot()
    {
        var cost = BillingService.CalculateCost(100, 10, 20, 1m, 0.1m, 2m);
        Assert.Equal(0.000131m, cost);
    }

    [Fact]
    public void UsesInputPriceWhenCachedPriceIsMissing()
    {
        var cost = BillingService.CalculateCost(100, 10, 20, 1m, null, 2m);
        Assert.Equal(0.000140m, cost);
    }

    [Fact]
    public void RoundsOnlyTheFinalCharge()
    {
        var cost = BillingService.CalculateCost(1, 0, 0, 0.0000004m, null, 0);
        Assert.Equal(0.00000000m, cost);
    }
}
