using System;
using UnityEngine;

public static class CentroDeDatos
{
	[Serializable]
	private class Datos
	{
		public int datosInt;

		public float datosFloat;

		public string datosString;

		public int[] datosArrayInt;

		public Texture2D[] datosTexture2D;
	}

	public static string rutaArchivo;

	public static int datosInt;

	public static float datosFloat;

	public static string datosString;

	public static int[] datosArrayInt;

	public static Texture2D[] datosTexture2D;

	public static void GuardarInt(string key, int valor)
	{
	}

	public static int CargarInt(string key)
	{
		return 0;
	}

	public static void GuardarFloat(string key, float valor)
	{
	}

	public static float CargarFloat(string key)
	{
		return 0f;
	}

	public static void GuardarString(string key, string valor)
	{
	}

	public static string CargarString(string key)
	{
		return null;
	}

	public static void GuardarArrayInt(string key, int[] valor)
	{
	}

	public static int[] CargarArrayInt(string key)
	{
		return null;
	}

	public static void GuardarTexture2D(string key, Texture2D[] valor)
	{
	}

	public static Texture2D[] CargarTexture2D(string key)
	{
		return null;
	}

	public static void GuardarDatos(string tipo, string key)
	{
	}

	public static void CargarDatos(string tipo, string key)
	{
	}
}
