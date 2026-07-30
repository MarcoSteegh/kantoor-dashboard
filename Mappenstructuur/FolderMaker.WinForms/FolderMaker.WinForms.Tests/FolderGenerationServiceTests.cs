namespace FolderMaker.WinForms.Tests;

public class FolderGenerationServiceTests
{
    [Fact]
    public void ValidateInput_RejectsInvalidYearRange()
    {
        var service = new FolderGenerationService();

        var result = service.ValidateInput("Klant", 2026, 2025);

        Assert.False(result.IsValid);
        Assert.Contains("Startjaar", result.Message);
    }

    [Fact]
    public void PrepareGeneration_UsesRootPathWhenRootAlreadyMatchesCustomerFolder()
    {
        var service = new FolderGenerationService();
        var rootPath = Path.Combine(Path.GetTempPath(), "FolderMakerTests", Guid.NewGuid().ToString("N"), "A B.V");
        Directory.CreateDirectory(rootPath);

        var plan = service.PrepareGeneration(rootPath, "A B.V.", null, 2024, 2024, new[] { "{year}/Jaardossier" });

        var normalizedRoot = Path.GetFullPath(rootPath).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        Assert.Equal(normalizedRoot, plan.BasePath, OperatingSystem.IsWindows() ? StringComparer.OrdinalIgnoreCase : StringComparer.Ordinal);
        Assert.Equal("A B.V", plan.SafeFolderName);
        Assert.Single(plan.OrderedPaths);
    }

    [Fact]
    public void ValidateInput_RejectsYearSpanGreaterThanFive()
    {
        var service = new FolderGenerationService();

        var result = service.ValidateInput("Klant", 2024, 2030);

        Assert.False(result.IsValid);
        Assert.Contains("max 5 jaar", result.Message);
    }
}
