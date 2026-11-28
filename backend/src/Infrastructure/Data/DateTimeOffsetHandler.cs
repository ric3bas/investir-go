using System.Data;
using Dapper;

namespace InvestirGo.API.Infrastructure.Data;

public sealed class DateTimeOffsetHandler : SqlMapper.TypeHandler<DateTimeOffset>
{
    public override void SetValue(IDbDataParameter parameter, DateTimeOffset value)
    {
        parameter.Value = value.ToUniversalTime();
    }

    public override DateTimeOffset Parse(object value)
    {
        return value switch
        {
            DateTimeOffset dto => dto,
            DateTime dt => new DateTimeOffset(dt, TimeSpan.Zero),
            _ => DateTimeOffset.Parse(value.ToString()!)
        };
    }
}

public sealed class NullableDateTimeOffsetHandler : SqlMapper.TypeHandler<DateTimeOffset?>
{
    public override void SetValue(IDbDataParameter parameter, DateTimeOffset? value)
    {
        parameter.Value = value.HasValue ? value.Value.ToUniversalTime() : DBNull.Value;
    }

    public override DateTimeOffset? Parse(object value)
    {
        if (value == null || value is DBNull) return null;
        return value switch
        {
            DateTimeOffset dto => dto,
            DateTime dt => new DateTimeOffset(dt, TimeSpan.Zero),
            _ => DateTimeOffset.Parse(value.ToString()!)
        };
    }
}
