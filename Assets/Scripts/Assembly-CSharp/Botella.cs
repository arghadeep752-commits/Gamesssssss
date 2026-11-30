public class Botella : Objeto
{
	public enum Tipo
	{
		Tipo_1 = 0,
		Tipo_2 = 1,
		Tipo_3 = 2
	}

	public Tipo tipo;

	public override void accion_general()
	{
	}

	public override void accion_secundaria(bool expulsarHaciaAdelante)
	{
	}
}
